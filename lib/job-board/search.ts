import type { D1Database } from "@/cloudflare-env";
import type { BoardJob } from "./model";
import { PAY_TYPES } from "./display";
import { isTag } from "./tags";
import { maxPayValue, minPayValue } from "./pay";
import { GUARANTEED_TYPES } from "./listing-tips";

export interface JobFilters {
  q: string; pay: string; page: number;
  /** A tag from lib/job-board/tags.ts, or empty. */
  tag?: string;
  /** Minimum guaranteed pay per video in approximate USD (lib/job-board/pay.ts), or null. */
  minPay?: number | null;
  /** Maximum guaranteed pay per video in approximate USD, or null for no upper limit. */
  maxPay?: number | null;
  /** "pay": highest guaranteed pay per video first. "new": newest first. "closing": soonest closing date first,
   *  open-ended listings last. Empty: featured first, then guaranteed pay, then newest (DEFAULT_ORDER). */
  sort?: string;
}
// tags is a comma-separated list. highlight_until and the pay column feed the row's look and pay filter.
export const PUBLIC_FIELDS = `id, company, title, description, compensation_type, compensation_text, cash_amount, deliverables, eligibility, usage_rights, application_url, CASE WHEN application_email IS NOT NULL THEN 1 ELSE 0 END AS email_apply_enabled, closing_at, verified_at, published_at, featured_until,
  highlight_until, pay_per_video_usd, company_slug, company_logo, (SELECT group_concat(tag) FROM board_job_tags t WHERE t.job_id=board_jobs.id) AS tags`;
/**
 * Admin only: interest in a listing from consented analytics (lib/analytics): distinct sessions that opened its brief or
 * page, and that clicked apply or sent a quick application. Analytics keep 90 days, so these are recent counts and
 * undercount visitors who declined analytics. Uses the analytics_events_job_time expression index. A job's own page shows
 * its views and apply clicks publicly since v3 (owner decision 2026-12-07; lib/job-board/showcase.ts jobStats).
 */
export const STATS_FIELDS = `(SELECT COUNT(DISTINCT e.session_id) FROM analytics_events e WHERE json_extract(e.properties,'$.jobId')=board_jobs.id AND e.name='job_brief_open') AS view_count,
  (SELECT COUNT(DISTINCT e.session_id) FROM analytics_events e WHERE json_extract(e.properties,'$.jobId')=board_jobs.id AND (e.name='apply_click' OR (e.name='application_sent' AND e.origin='server'))) AS apply_count`;
export const VISIBLE = "status='published' AND (closing_at IS NULL OR closing_at>?)";
export function visibleBindings(now: string) { return [now]; }
/** Newest first, where an auto-bumped listing counts as new again from its last bump. */
export const RECENCY = "COALESCE(bumped_at, published_at)";
/**
 * Listings with guaranteed pay (cash, or base + bonus) rank above commission-only, results-only and gifted ones, newest
 * first within each group (owner decision 2026-12-13). In the feed, creators opened 15% of the guaranteed-pay listings
 * they saw and 6% of the rest, and the one that got most apply clicks lost them as newer listings pushed it down.
 */
export const GUARANTEED_FIRST = `CASE WHEN compensation_type IN (${GUARANTEED_TYPES.map(t => `'${t}'`).join(",")}) THEN 0 ELSE 1 END`;

/**
 * ORDER BY for a feed sort (JobFilters.sort), shared by /jobs and the homepage feed. The chosen sorts ignore Featured;
 * the default pins live Featured listings first, newest payment first.
 */
export function feedOrder(sort: string | undefined, now: string): { sql: string; values: string[] } {
  if (sort === "pay") return { sql: `pay_per_video_usd IS NULL, pay_per_video_usd DESC, ${RECENCY} DESC, id`, values: [] };
  if (sort === "new") return { sql: `${RECENCY} DESC, id`, values: [] };
  if (sort === "closing") return { sql: `closing_at IS NULL, closing_at, ${RECENCY} DESC, id`, values: [] };
  return { sql: `CASE WHEN featured_until>? THEN 0 ELSE 1 END, CASE WHEN featured_until>? THEN featured_paid_at END DESC, ${GUARANTEED_FIRST}, ${RECENCY} DESC, id`, values: [now, now] };
}

/** The WHERE clause and bindings for a set of feed filters (also used by alerts and RSS). */
export function filterClauses(filters: Partial<JobFilters>, now: string) {
  const clauses = [VISIBLE];
  const values: (string | number)[] = visibleBindings(now);
  if (filters.q) {
    clauses.push("(title LIKE ? ESCAPE '\\' OR company LIKE ? ESCAPE '\\' OR description LIKE ? ESCAPE '\\')");
    const q = `%${filters.q.slice(0, 100).replace(/[\\%_]/g, x => `\\${x}`)}%`; values.push(q, q, q);
  }
  if (filters.pay && (PAY_TYPES as readonly string[]).includes(filters.pay)) { clauses.push("compensation_type=?"); values.push(filters.pay); }
  if (isTag(filters.tag)) { clauses.push("id IN (SELECT job_id FROM board_job_tags WHERE tag=?)"); values.push(filters.tag); }
  const minPay = minPayValue(filters.minPay);
  if (minPay !== null) { clauses.push("pay_per_video_usd>=?"); values.push(minPay); }
  const maxPay = maxPayValue(filters.maxPay);
  if (maxPay !== null) { clauses.push("pay_per_video_usd<=?"); values.push(maxPay); }
  return { where: clauses.join(" AND "), values };
}

export async function listBoardJobs(db: D1Database, filters: JobFilters, now = new Date().toISOString()) {
  const { where, values } = filterClauses(filters, now);
  const pageSize = 20;
  const requestedPage = Math.max(1, Math.floor(filters.page) || 1);
  const order = feedOrder(filters.sort, now);
  const selectPage = (page: number) => db.prepare(`SELECT ${PUBLIC_FIELDS} FROM board_jobs WHERE ${where} ORDER BY ${order.sql} LIMIT ? OFFSET ?`)
    .bind(...values, ...order.values, pageSize, Math.min(Number.MAX_SAFE_INTEGER, (page - 1) * pageSize)).all<BoardJob>();
  // The normal page does not depend on the count. Start both reads together
  // instead of adding a second database round trip to every public page load.
  const [count, requestedJobs] = await Promise.all([
    db.prepare(`SELECT COUNT(*) AS total FROM board_jobs WHERE ${where}`).bind(...values).first<{ total: number }>(),
    selectPage(requestedPage),
  ]);
  const total = count?.total || 0;
  const page = Math.min(requestedPage, Math.max(1, Math.ceil(total / pageSize)));
  const jobs = page === requestedPage ? requestedJobs : await selectPage(page);
  return { jobs: jobs.results, total, page, pageSize };
}
export async function boardFilterSnapshot(db: D1Database, now = new Date().toISOString()) {
  const [counts, tags, types] = await Promise.all([
    db.prepare(`SELECT COUNT(*) AS total,
      COALESCE(SUM(CASE WHEN compensation_type='cash' THEN 1 ELSE 0 END), 0) AS cash,
      MIN(closing_at) AS nextClosing,
      MIN(CASE WHEN featured_until>? THEN featured_until END) AS nextFeatureEnd,
      MIN(CASE WHEN highlight_until>? THEN highlight_until END) AS nextHighlightEnd
      FROM board_jobs WHERE ${VISIBLE}`).bind(now, now, ...visibleBindings(now))
      .first<{ total: number; cash: number; nextClosing: string | null; nextFeatureEnd: string | null; nextHighlightEnd: string | null }>(),
    db.prepare(`SELECT tag, COUNT(*) AS n FROM board_job_tags WHERE job_id IN (SELECT id FROM board_jobs WHERE ${VISIBLE}) GROUP BY tag`)
      .bind(...visibleBindings(now)).all<{ tag: string; n: number }>(),
    db.prepare(`SELECT compensation_type AS type, COUNT(*) AS n FROM board_jobs WHERE ${VISIBLE} GROUP BY compensation_type`)
      .bind(...visibleBindings(now)).all<{ type: string; n: number }>(),
  ]);
  // Cached pages expire when a featured or highlighted listing drops back to a plain row.
  const deadlines = [counts?.nextClosing, counts?.nextFeatureEnd, counts?.nextHighlightEnd].map(value => value ? Date.parse(value) : Infinity);
  const tagCounts: Record<string, number> = {};
  for (const row of tags.results) if (isTag(row.tag)) tagCounts[row.tag] = row.n;
  const payCounts: Record<string, number> = {};
  for (const row of types.results) payCounts[row.type] = row.n;
  return { counts: { total: counts?.total || 0, cash: counts?.cash || 0, tags: tagCounts, pay: payCounts }, validUntil: Math.min(...deadlines) };
}

/** Counts for the feed's filter menus under the current filters: each facet ignores only its own filter, so
 *  "TikTok 4" means 4 results if you pick TikTok now. */
export async function facetCounts(db: D1Database, filters: Partial<JobFilters>, now = new Date().toISOString()) {
  const payWhere = filterClauses({ ...filters, pay: "" }, now), tagWhere = filterClauses({ ...filters, tag: "" }, now);
  const [types, tags] = await Promise.all([
    db.prepare(`SELECT compensation_type AS type, COUNT(*) AS n FROM board_jobs WHERE ${payWhere.where} GROUP BY compensation_type`).bind(...payWhere.values).all<{ type: string; n: number }>(),
    db.prepare(`SELECT tag, COUNT(*) AS n FROM board_job_tags WHERE job_id IN (SELECT id FROM board_jobs WHERE ${tagWhere.where}) GROUP BY tag`).bind(...tagWhere.values).all<{ tag: string; n: number }>(),
  ]);
  const pay: Record<string, number> = {}, tagCounts: Record<string, number> = {};
  let total = 0;
  for (const row of types.results) { pay[row.type] = row.n; total += row.n; }
  for (const row of tags.results) if (isTag(row.tag)) tagCounts[row.tag] = row.n;
  return { total, cash: pay.cash || 0, pay, tags: tagCounts };
}

export async function boardFilterCounts(db: D1Database, now = new Date().toISOString()) {
  return (await boardFilterSnapshot(db, now)).counts;
}
