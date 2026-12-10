import type { D1Database } from "@/cloudflare-env";
import { VISIBLE, visibleBindings, RECENCY } from "./search";
import type { SuggestedJob } from "./profile-suggestions";

/** Open listings the creator hasn't applied to yet, featured then newest; ranked in the browser once niches are known. */
export async function suggestionCandidates(db: D1Database, userId: string, now = new Date().toISOString()): Promise<SuggestedJob[]> {
  const rows = await db.prepare(`SELECT id, company, title, compensation_type, pay_per_video_usd,
    CASE WHEN application_email IS NOT NULL THEN 1 ELSE 0 END AS quick,
    CASE WHEN featured_until>? THEN 1 ELSE 0 END AS featured,
    (SELECT group_concat(tag) FROM board_job_tags t WHERE t.job_id=board_jobs.id) AS tags
    FROM board_jobs WHERE ${VISIBLE} AND id NOT IN (SELECT job_id FROM board_applications WHERE user_id=?)
    ORDER BY featured DESC, ${RECENCY} DESC, id LIMIT 50`)
    .bind(now, ...visibleBindings(now), userId)
    .all<Omit<SuggestedJob, "tags" | "quick" | "featured"> & { tags: string | null; quick: number; featured: number }>();
  return rows.results.map(row => ({ ...row, tags: row.tags ? row.tags.split(",") : [], quick: Boolean(row.quick), featured: Boolean(row.featured) }));
}
