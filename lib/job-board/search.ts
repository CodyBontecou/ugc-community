import type { D1Database } from "@/cloudflare-env";
import type { BoardJob } from "./model";

export interface JobFilters { q: string; pay: string; page: number }
export const PUBLIC_FIELDS = "id, company, title, description, compensation_type, compensation_text, cash_amount, deliverables, eligibility, usage_rights, application_url, CASE WHEN application_email IS NOT NULL THEN 1 ELSE 0 END AS email_apply_enabled, closing_at, verified_at, published_at, featured_until";
export const VISIBLE = "status='published' AND (closing_at IS NULL OR closing_at>?)";
export function visibleBindings(now: string) { return [now]; }
export async function listBoardJobs(db: D1Database, filters: JobFilters, now = new Date().toISOString()) {
  const clauses = [VISIBLE];
  const values: (string | number)[] = visibleBindings(now);
  if (filters.q) {
    clauses.push("(title LIKE ? ESCAPE '\\' OR company LIKE ? ESCAPE '\\' OR description LIKE ? ESCAPE '\\')");
    const q = `%${filters.q.slice(0, 100).replace(/[\\%_]/g, x => `\\${x}`)}%`; values.push(q, q, q);
  }
  if (["cash", "mixed", "performance_only", "affiliate", "gifted_or_unpaid", "unspecified"].includes(filters.pay)) { clauses.push("compensation_type=?"); values.push(filters.pay); }
  const where = clauses.join(" AND ");
  const pageSize = 20;
  const requestedPage = Math.max(1, Math.floor(filters.page) || 1);
  const selectPage = (page: number) => db.prepare(`SELECT ${PUBLIC_FIELDS} FROM board_jobs WHERE ${where} ORDER BY CASE WHEN featured_until>? THEN 0 ELSE 1 END,
    CASE WHEN featured_until>? THEN featured_paid_at END DESC, published_at DESC, id LIMIT ? OFFSET ?`)
    .bind(...values, now, now, pageSize, Math.min(Number.MAX_SAFE_INTEGER, (page - 1) * pageSize)).all<BoardJob>();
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
  const counts = await db.prepare(`SELECT COUNT(*) AS total,
    COALESCE(SUM(CASE WHEN compensation_type='cash' THEN 1 ELSE 0 END), 0) AS cash,
    MIN(closing_at) AS nextClosing,
    MIN(CASE WHEN featured_until>? THEN featured_until END) AS nextFeatureEnd
    FROM board_jobs WHERE ${VISIBLE}`).bind(now, ...visibleBindings(now)).first<{ total: number; cash: number; nextClosing: string | null; nextFeatureEnd: string | null }>();
  // Cached pages expire when a featured listing drops back into date order.
  const deadlines = [counts?.nextClosing ? Date.parse(counts.nextClosing) : Infinity, counts?.nextFeatureEnd ? Date.parse(counts.nextFeatureEnd) : Infinity];
  return { counts: { total: counts?.total || 0, cash: counts?.cash || 0 }, validUntil: Math.min(...deadlines) };
}

export async function boardFilterCounts(db: D1Database, now = new Date().toISOString()) {
  return (await boardFilterSnapshot(db, now)).counts;
}
