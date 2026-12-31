import type { D1Database } from "@/cloudflare-env";

/** Whether the account may use the brand posting APIs: suspended and banned accounts, and unknown ids, may not. */
export async function isActiveAccount(db: D1Database, userId: string) {
  const row = await db.prepare("SELECT status FROM users WHERE id=?").bind(userId).first<{ status: string }>();
  return row?.status === "active";
}

/** Removes what a suspended or banned account had in flight: its sign-ins and its held approvals. */
export async function revokeAccountAccess(db: D1Database, userId: string) {
  await db.batch([
    db.prepare("DELETE FROM board_held_approvals WHERE job_id IN (SELECT id FROM board_jobs WHERE submitter_user_id=?)").bind(userId),
    db.prepare("DELETE FROM sessions WHERE user_id=?").bind(userId),
  ]);
}
