import type { D1Database } from "@/cloudflare-env";

/**
 * Which dashboard a signed-in user sees: "creator" (profile + applications) or "brand" (job postings).
 * Stored in users.role; users.role_chosen_at says whether the user actually picked it (migration 0015).
 */
export const DASHBOARD_ROLES = ["creator", "brand"] as const;
export type DashboardRole = (typeof DASHBOARD_ROLES)[number];
export const isDashboardRole = (value: unknown): value is DashboardRole => DASHBOARD_ROLES.includes(value as DashboardRole);

export type DashboardRoleState =
  /** The user picked this side. */
  | { role: DashboardRole; source: "chosen" }
  /** Not picked yet, but their activity points one way: show that dashboard without asking. */
  | { role: DashboardRole; source: "inferred" }
  /** Not picked and no activity: ask. */
  | { role: null; source: "unknown" };

/** Reads the user's choice, or infers it from what they've done on the board. Never writes. */
export async function dashboardRole(db: D1Database, userId: string): Promise<DashboardRoleState> {
  const row = await db.prepare(`SELECT u.role, u.role_chosen_at,
      EXISTS(SELECT 1 FROM board_jobs WHERE submitter_user_id=u.id) AS posted,
      EXISTS(SELECT 1 FROM board_creator_profiles WHERE user_id=u.id) OR EXISTS(SELECT 1 FROM board_applications WHERE user_id=u.id) AS created
    FROM users u WHERE u.id=?`).bind(userId)
    .first<{ role: string; role_chosen_at: number | null; posted: number; created: number }>();
  if (!row) return { role: null, source: "unknown" };
  if (row.role_chosen_at && isDashboardRole(row.role)) return { role: row.role, source: "chosen" };
  // Creator activity wins a tie: the creator dashboard still links to postings.
  if (row.created) return { role: "creator", source: "inferred" };
  if (row.posted) return { role: "brand", source: "inferred" };
  return { role: null, source: "unknown" };
}

export async function setDashboardRole(db: D1Database, userId: string, role: DashboardRole, now = Date.now()) {
  if (!isDashboardRole(role)) throw new Error("Unknown dashboard role");
  const result = await db.prepare("UPDATE users SET role=?, role_chosen_at=?, updated_at=? WHERE id=?").bind(role, now, now, userId).run();
  if (!result.meta.changes) throw new Error("Account not found");
}

export type PosterJob = { id: string; title: string; company: string; status: string; closing_at: string | null; created_at: string; featured_until: string | null };
export type PosterSummary = { total: number; published: number; pending: number; jobs: PosterJob[] };

/** The poster dashboard's overview: counts by status and the most recent listings. Analytics stay on /dashboard/postings. */
export async function posterSummary(db: D1Database, userId: string, limit = 5, now = new Date().toISOString()): Promise<PosterSummary> {
  const [counts, jobs] = await Promise.all([
    db.prepare(`SELECT COUNT(*) AS total,
        COALESCE(SUM(status='published' AND (closing_at IS NULL OR closing_at>?)),0) AS published,
        COALESCE(SUM(status='pending_review'),0) AS pending
      FROM board_jobs WHERE submitter_user_id=? AND edit_of IS NULL`).bind(now, userId).first<{ total: number; published: number; pending: number }>(),
    db.prepare(`SELECT id,title,company,status,closing_at,created_at,featured_until FROM board_jobs
      WHERE submitter_user_id=? AND edit_of IS NULL ORDER BY created_at DESC,id LIMIT ?`).bind(userId, limit).all<PosterJob>(),
  ]);
  return { total: counts?.total || 0, published: counts?.published || 0, pending: counts?.pending || 0, jobs: jobs.results };
}

export function posterJobStatus(job: Pick<PosterJob, "status" | "closing_at">, now = new Date().toISOString()) {
  if (job.status === "published" && job.closing_at && job.closing_at <= now) return "Closed";
  return ({ pending_review: "Awaiting review", needs_changes: "Needs changes", published: "Live", rejected: "Not approved", closed: "Closed" } as Record<string, string>)[job.status] || "Unavailable";
}
