import type { D1Database } from "@/cloudflare-env";
import type { BoardJob } from "./model";
import { PUBLIC_FIELDS, RECENCY, VISIBLE, visibleBindings } from "./search";
import { clickDay } from "./apply-clicks";
import { currentFeaturedPrice } from "./featured";
import { FEATURED_SPOTS, isFeatured } from "./featured-terms";

/**
 * Data for the v3 public pages (redesign canvas "v3": Home, Job, Browse, Rail): the rotating featured rail, the
 * homepage card rows and ranked table, and the public stats on a job page.
 */

/** A listing plus the video count its brand gave in the structured form (null on older, free-text listings). */
export type ShowcaseJob = BoardJob & { videos: number | null; video_period: string | null; featured_spots?: number | null };
export const SHOWCASE_FIELDS = `${PUBLIC_FIELDS}, json_extract(submission_terms,'$.deliverables.videos') AS videos, json_extract(submission_terms,'$.deliverables.per') AS video_period`;

/**
 * Live featured listings, newest payment first, with the rail spots each holds now: its first feature's spots while
 * that runs, plus extra spots bought later that haven't ended. A listing whose first feature ended keeps its cards
 * while extra spots are live.
 */
const EXTRA_SPOTS = `(SELECT COALESCE(SUM(s.spots), 0) FROM board_featured_spots s WHERE s.job_id=board_jobs.id AND s.refunded_at IS NULL AND s.until>?)`;
export async function featuredJobs(db: D1Database, limit: number, now = new Date().toISOString()) {
  const rows = await db.prepare(`SELECT * FROM (SELECT ${SHOWCASE_FIELDS}, featured_paid_at,
      CASE WHEN featured_until>? THEN MAX(1, featured_spots) ELSE 0 END + ${EXTRA_SPOTS} AS featured_spots
    FROM board_jobs WHERE ${VISIBLE} AND featured_paid_at IS NOT NULL AND featured_refunded_at IS NULL) WHERE featured_spots>0
    ORDER BY featured_paid_at DESC, id LIMIT ?`)
    .bind(now, now, ...visibleBindings(now), limit).all<ShowcaseJob>();
  return rows.results;
}

const WEEK = 7 * 86400_000;
/** The homepage feed lists every open job up to this many (the board has well under it). */
export const FEED_LIMIT = 200;
/** How the homepage's job table is narrowed (its platform menu). The order is fixed: Featured first, then newest. */
export type TopOptions = { platform?: string };
export const topOptions = (params: Record<string, string | string[] | undefined>): TopOptions => {
  const one = (key: string) => typeof params[key] === "string" ? params[key] as string : "";
  return { platform: ["tiktok", "instagram", "youtube"].includes(one("platform")) ? one("platform") : "" };
};

/**
 * The open board in numbers, for the hero's stat line (owner decision 2026-12-09: jobs and pay only, never views or
 * growth). Monthly pay is per-video pay times videos a month, the cards' TOTAL, so listings without structured
 * terms don't count toward it.
 */
export type BoardStats = { total: number; cash: number; minPay: number | null; maxPay: number | null; maxMonthly: number | null };
const BOARD_STATS = `COUNT(*) AS total,
  COALESCE(SUM(compensation_type IN ('cash','mixed') AND cash_amount>0), 0) AS cash,
  MIN(pay_per_video_usd) AS minPay, MAX(pay_per_video_usd) AS maxPay,
  MAX(pay_per_video_usd * json_extract(submission_terms,'$.deliverables.videos')
    * CASE json_extract(submission_terms,'$.deliverables.per') WHEN 'month' THEN 1 WHEN 'week' THEN 4 WHEN 'day' THEN 30 END) AS maxMonthly`;

/** The homepage: card rows (recent, highest paying this week), the ranked table and the board's size. */
export async function homeShowcase(db: D1Database, now = new Date().toISOString(), options: TopOptions = {}) {
  const weekAgo = new Date(Date.parse(now) - WEEK).toISOString();
  const select = (where: string, order: string, limit: number, ...extra: (string | number)[]) =>
    db.prepare(`SELECT ${SHOWCASE_FIELDS} FROM board_jobs WHERE ${VISIBLE}${where} ORDER BY ${order} LIMIT ?`).bind(...visibleBindings(now), ...extra, limit).all<ShowcaseJob>().then(r => r.results);
  const byPay = `pay_per_video_usd DESC, ${RECENCY} DESC, id`;
  const [recent, weekTop, newest, count] = await Promise.all([
    select("", `${RECENCY} DESC, id`, 8),
    select(" AND pay_per_video_usd IS NOT NULL AND published_at>=?", byPay, 8, weekAgo),
    // The full feed, newest first (bumps count as new); Featured listings are pinned above it below.
    options.platform
      ? select(" AND id IN (SELECT job_id FROM board_job_tags WHERE tag=?)", `${RECENCY} DESC, id`, FEED_LIMIT, options.platform)
      : select("", `${RECENCY} DESC, id`, FEED_LIMIT),
    db.prepare(`SELECT ${BOARD_STATS} FROM board_jobs WHERE ${VISIBLE}`).bind(...visibleBindings(now)).first<BoardStats>(),
  ]);
  // Paid (Featured) listings are pinned at the top; the rest stay in date order.
  const live = (job: ShowcaseJob) => isFeatured(job, now);
  const feed = [...newest.filter(live), ...newest.filter(job => !live(job))];
  // A quiet week still fills the row: top up with the best-paying listings overall.
  const paid = newest.filter(job => job.pay_per_video_usd).sort((a, b) => (b.pay_per_video_usd || 0) - (a.pay_per_video_usd || 0));
  const highest = weekTop.length >= 4 ? weekTop : [...weekTop, ...paid.filter(job => !weekTop.some(w => w.id === job.id))].slice(0, 8);
  const stats: BoardStats = { total: Number(count?.total || 0), cash: Number(count?.cash || 0), minPay: count?.minPay ?? null, maxPay: count?.maxPay ?? null, maxMonthly: count?.maxMonthly ?? null };
  return { recent, highest, highestIsWeek: weekTop.length >= 4, feed, total: stats.total, stats, options: { platform: options.platform || "" } };
}

export type DayCount = { day: string; views: number; applies: number };
export interface JobStats {
  /** Distinct sessions that opened the listing (analytics, consented visitors only, kept 90 days). */
  views: number;
  /** Apply clicks counted on the server (/go) plus quick applications sent. */
  applies: number;
  /** Rank by guaranteed pay per video among open listings, or null when the listing states no per-video pay. */
  payRank: number | null;
  openJobs: number;
  /** The last 30 local days, oldest first. */
  daily: DayCount[];
}

/** Public interest in one listing. Shown on its page (owner decision 2026-12-07: always, even when small). */
export async function jobStats(db: D1Database, job: { id: string; pay_per_video_usd?: number | null }, now = new Date()): Promise<JobStats> {
  const iso = now.toISOString(), start = new Date(now.getTime() - 29 * 86400_000);
  const days = Array.from({ length: 30 }, (_, i) => clickDay(new Date(start.getTime() + i * 86400_000)));
  const [views, viewDays, clicks, clickDays, sent, rank] = await Promise.all([
    db.prepare(`SELECT COUNT(DISTINCT session_id) AS n FROM analytics_events WHERE json_extract(properties,'$.jobId')=? AND name='job_brief_open'`).bind(job.id).first<{ n: number }>(),
    db.prepare(`SELECT date(received_at,'-4 hours') AS day, COUNT(DISTINCT session_id) AS n FROM analytics_events
      WHERE json_extract(properties,'$.jobId')=? AND name='job_brief_open' AND received_at>=? GROUP BY day`).bind(job.id, new Date(start.getTime() - 86400_000).toISOString()).all<{ day: string; n: number }>(),
    db.prepare(`SELECT COALESCE(SUM(clicks),0) AS n FROM board_apply_clicks WHERE job_id=?`).bind(job.id).first<{ n: number }>(),
    db.prepare(`SELECT day, clicks AS n FROM board_apply_clicks WHERE job_id=? AND day>=?`).bind(job.id, days[0]).all<{ day: string; n: number }>(),
    db.prepare(`SELECT COUNT(*) AS n FROM board_applications WHERE job_id=? AND status='sent'`).bind(job.id).first<{ n: number }>(),
    db.prepare(`SELECT COUNT(*) AS open, SUM(CASE WHEN pay_per_video_usd>? THEN 1 ELSE 0 END) AS above FROM board_jobs WHERE ${VISIBLE}`)
      .bind(job.pay_per_video_usd ?? 0, ...visibleBindings(iso)).first<{ open: number; above: number | null }>(),
  ]);
  const viewMap = new Map(viewDays.results.map(r => [r.day, Number(r.n)])), clickMap = new Map(clickDays.results.map(r => [r.day, Number(r.n)]));
  return {
    views: Number(views?.n || 0),
    applies: Number(clicks?.n || 0) + Number(sent?.n || 0),
    payRank: job.pay_per_video_usd ? Number(rank?.above || 0) + 1 : null,
    openJobs: Number(rank?.open || 0),
    daily: days.map(day => ({ day, views: viewMap.get(day) || 0, applies: clickMap.get(day) || 0 })),
  };
}

/**
 * What the rail needs: live featured jobs (up to FEATURED_SPOTS), the best-paying open jobs to pad a thin pool, the
 * spots held (paid listings in review count too) and the current price. The earliest feature end bounds the page cache.
 */
export async function railSource(db: D1Database, now = new Date().toISOString()) {
  const [featured, price, extra] = await Promise.all([featuredJobs(db, FEATURED_SPOTS, now), currentFeaturedPrice(db, now),
    db.prepare("SELECT MIN(until) AS next FROM board_featured_spots WHERE refunded_at IS NULL AND until>?").bind(now).first<{ next: string | null }>()]);
  // The next time any spot ends (a first feature or an extra spot) changes the rail.
  const t = Date.parse(now);
  const ends = [...featured.map(job => job.featured_until), extra?.next].map(end => Date.parse(end || "")).filter(end => Number.isFinite(end) && end > t);
  return { featured, held: price.activeFeatured, priceCents: price.cents, validUntil: ends.length ? Math.min(...ends) : Infinity };
}

/** "More jobs" under a job page (TrustMRR's "More startups for sale"): featured first, then best paid, never this job. */
export async function moreJobs(db: D1Database, excludeId: string, limit = 3, now = new Date().toISOString()) {
  const rows = await db.prepare(`SELECT ${SHOWCASE_FIELDS} FROM board_jobs WHERE ${VISIBLE} AND id<>? ORDER BY (featured_until>?) DESC, pay_per_video_usd IS NULL, pay_per_video_usd DESC, ${RECENCY} DESC, id LIMIT ?`)
    .bind(...visibleBindings(now), excludeId, now, limit).all<ShowcaseJob>();
  return rows.results;
}
