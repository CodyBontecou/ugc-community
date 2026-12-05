import type { D1Database } from "@/cloudflare-env";
import type { BoardJob } from "./model";
import { PUBLIC_FIELDS, VISIBLE, visibleBindings } from "./search";

// Jobs a signed-in creator saved for later. Only live listings can be saved. A saved listing that closes stays in
// the list, marked closed, until it is removed.
export const MAX_SAVED = 200;

export async function saveJob(db: D1Database, userId: string, jobId: string, now = new Date().toISOString()) {
  const result = await db.prepare(`INSERT OR IGNORE INTO board_saved_jobs (user_id, job_id, created_at)
    SELECT ?, id, ? FROM board_jobs WHERE id=? AND ${VISIBLE} AND (SELECT COUNT(*) FROM board_saved_jobs WHERE user_id=?) < ?`)
    .bind(userId, now, jobId, ...visibleBindings(now), userId, MAX_SAVED).run();
  return Boolean(result.meta.changes);
}

export async function unsaveJob(db: D1Database, userId: string, jobId: string) {
  await db.prepare("DELETE FROM board_saved_jobs WHERE user_id=? AND job_id=?").bind(userId, jobId).run();
}

export async function isSaved(db: D1Database, userId: string, jobId: string) {
  return Boolean(await db.prepare("SELECT 1 FROM board_saved_jobs WHERE user_id=? AND job_id=?").bind(userId, jobId).first());
}

export type SavedJob = BoardJob & { saved_at: string; open: number };
/** Saved jobs, newest save first. Closed listings come back with only the fields a closed row shows. */
export async function savedJobs(db: D1Database, userId: string, now = new Date().toISOString()) {
  const rows = await db.prepare(`SELECT ${PUBLIC_FIELDS}, s.created_at AS saved_at, CASE WHEN ${VISIBLE} THEN 1 ELSE 0 END AS open
    FROM board_saved_jobs s JOIN board_jobs ON board_jobs.id=s.job_id WHERE s.user_id=? ORDER BY s.created_at DESC`)
    .bind(...visibleBindings(now), userId).all<SavedJob>();
  return rows.results;
}
