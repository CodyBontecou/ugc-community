import type { D1Database } from "@/cloudflare-env";

/**
 * Brand listings submitted before accounts moved to D1 (December 2026) still carry the old Neon user id, which no
 * D1 account has, so their owners can't see them in /dashboard/postings or feature them. When someone signs in with
 * a verified email (a magic link proves the inbox; Google reports its own verification), they take over the
 * orphaned direct listings submitted with that contact email. A listing whose owner account exists is never moved.
 *
 * Quick-apply profiles from before the move can't be matched this way: they store no email, and the Neon accounts
 * that mapped their ids to emails are gone. Their owners create a profile again.
 */
export async function claimOrphanedListings(db: D1Database, user: { id: string; email: string; emailVerified: boolean }) {
  const email = user.email.trim().toLowerCase();
  if (!user.emailVerified || !email) return 0;
  // updated_at is left alone: it is the review's concurrency token, and nothing about the listing changed.
  const result = await db.prepare(`UPDATE board_jobs SET submitter_user_id=?
    WHERE source_kind='direct' AND lower(trim(submitter_email))=?
      AND (submitter_user_id IS NULL OR NOT EXISTS (SELECT 1 FROM users u WHERE u.id=board_jobs.submitter_user_id))`)
    .bind(user.id, email).run();
  return result.meta.changes ?? 0;
}
