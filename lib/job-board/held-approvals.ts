import type { D1Database } from "@/cloudflare-env";
import { unconfirmedEmails } from "./listing-emails";
import { reviewJob, type ReviewInput } from "./store";

type Finish = (db: D1Database, review: ReviewInput, removed: { removedLogo: string | null; removedVideoFiles: string[] }) => Promise<unknown>;

/**
 * After an address is confirmed: applies the approvals that waited for it, so the listing goes live without a second
 * review. An approval of a version that changed since is dropped (the listing is back in the queue), and so is one whose owner is not an active account, and so is one that
 * can't be applied any more, for example because the closing date passed.
 */
export async function releaseHeldApprovals(db: D1Database, userId: string, finish: Finish) {
  const held = await db.prepare(`SELECT h.job_id, h.review_json, h.job_updated_at=j.updated_at AS current FROM board_held_approvals h JOIN board_jobs j ON j.id=h.job_id
    JOIN users u ON u.id=j.submitter_user_id WHERE j.submitter_user_id=? AND u.status='active'`).bind(userId).all<{ job_id: string; review_json: string; current: number }>();
  const live: string[] = [];
  for (const row of held.results) {
    if (row.current && (await unconfirmedEmails(db, row.job_id)).emails.length) continue;
    // Deleting it first claims it: confirming twice at once publishes once.
    const claimed = await db.prepare("DELETE FROM board_held_approvals WHERE job_id=?").bind(row.job_id).run();
    if (!claimed.meta.changes || !row.current) continue;
    try {
      const review = JSON.parse(row.review_json) as ReviewInput;
      const removed = await reviewJob(db, review);
      live.push(row.job_id);
      await finish(db, review, removed);
    } catch (error) { console.error("Applying a held approval failed; the listing is back in the review queue", row.job_id, error instanceof Error ? error.message : error); }
  }
  return live;
}

/**
 * Puts listings back in the review queue when their held approval no longer stands: the listing changed, or its owner is suspended or banned, or its
 * addresses are fine now without the approval having been applied. Run by the 10-minute cron.
 */
export async function requeueStaleHolds(db: D1Database, now = new Date()) {
  const held = await db.prepare(`SELECT h.job_id, COALESCE(h.job_updated_at=j.updated_at, 0) AS current,
    COALESCE(u.status='active', 0) AS active FROM board_held_approvals h LEFT JOIN board_jobs j ON j.id=h.job_id LEFT JOIN users u ON u.id=j.submitter_user_id
    WHERE h.created_at<? LIMIT 50`).bind(new Date(now.getTime() - 10 * 60_000).toISOString()).all<{ job_id: string; current: number; active: number }>();
  let requeued = 0;
  for (const row of held.results) {
    if (row.current && row.active && (await unconfirmedEmails(db, row.job_id)).emails.length) continue;
    requeued += (await db.prepare("DELETE FROM board_held_approvals WHERE job_id=?").bind(row.job_id).run()).meta.changes;
  }
  return requeued;
}
