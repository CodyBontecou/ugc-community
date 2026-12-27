import type { D1Database } from "@/cloudflare-env";
import { editChanges, type EditChange } from "./edit-changes.mjs";
import type { BoardJob } from "./model";

// Editing a live listing. The brand's changes are saved as their own board_jobs row (edit_of = the live listing) that
// waits in the normal review queue; the live listing stays up unchanged until a reviewer approves them. Approving
// copies them onto the live row (applyEdit), so its link, applications, stats and Featured time all stay.
// Edit rows are never published, so every public query leaves them out; owner-facing lists filter on edit_of IS NULL.

/** New edits an account can send in a day. Changing one that is still waiting doesn't count. */
export const MAX_EDITS_PER_DAY = 10;
export const OPEN_EDIT = "status IN ('pending_review','needs_changes')";

export type OpenEdit = { id: string; status: string; example_videos: string | null };

/** The edit of this listing that is still waiting for review or for the brand's answers. */
export const openEdit = (db: D1Database, jobId: string) =>
  db.prepare(`SELECT id, status, example_videos FROM board_jobs WHERE edit_of=? AND ${OPEN_EDIT}`).bind(jobId).first<OpenEdit>();

/** The live listing an edit belongs to, for links that name the edit itself. Null for ordinary listings. */
export async function editedListing(db: D1Database, jobId: string, userId: string) {
  return (await db.prepare("SELECT edit_of FROM board_jobs WHERE id=? AND submitter_user_id=?").bind(jobId, userId).first<{ edit_of: string | null }>())?.edit_of ?? null;
}

/** For reviewers: what each edit among these rows changes on its live listing, by edit id. */
export async function changesByEdit(db: D1Database, rows: { id: string; edit_of?: string | null }[]) {
  const out = new Map<string, { live: BoardJob; changes: EditChange[] }>();
  const edits = rows.filter(row => row.edit_of);
  const tagged = "SELECT *, (SELECT group_concat(tag) FROM board_job_tags t WHERE t.job_id=board_jobs.id) AS tags FROM board_jobs WHERE id IN";
  for (let i = 0; i < edits.length; i += 40) {
    const some = edits.slice(i, i + 40), ids = [...new Set(some.flatMap(row => [row.id, row.edit_of!]))];
    const found = new Map((await db.prepare(`${tagged} (${ids.map(() => "?").join(",")})`).bind(...ids).all<BoardJob>()).results.map(job => [job.id, job]));
    for (const { id, edit_of } of some) {
      const live = found.get(edit_of!), edit = found.get(id);
      if (live && edit) out.set(id, { live, changes: editChanges(live, edit) });
    }
  }
  return out;
}

/** Ends a waiting edit when its listing stops being live (closed early, rejected or closed in review). */
export const closeOpenEdit = async (db: D1Database, jobId: string, now = new Date().toISOString()) => {
  await db.batch([
    db.prepare(`UPDATE board_job_clarifications SET outcome='closed' WHERE answered_at IS NULL AND outcome IS NULL
      AND job_id IN (SELECT id FROM board_jobs WHERE edit_of=? AND ${OPEN_EDIT})`).bind(jobId),
    db.prepare(`UPDATE board_jobs SET status='closed', updated_at=? WHERE edit_of=? AND ${OPEN_EDIT}`).bind(now, jobId),
  ]);
};
