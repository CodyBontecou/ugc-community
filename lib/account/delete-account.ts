import type { D1Database, R2Bucket } from "@/cloudflare-env";

/**
 * Deletes an account for good (docs/accounts.md). Its live listings close, applications it sent lose everything about the
 * person, and everything else tied to it is removed. What stays carries no name, address or account: closed listings (the
 * company and the terms), blank applications so a brand's numbers still add up, and payment records.
 */

/** Every table column that can point at a person. The test fails when a migration adds one that isn't here. */
export const PERSONAL_COLUMNS: Record<string, string[]> = {
  users: ["email"], sessions: ["user_id"], accounts: ["user_id"],
  board_jobs: ["submitter_user_id", "submitter_email", "application_email"],
  board_applications: ["user_id", "recipient", "reply_email"], board_application_drafts: ["email"],
  board_collabs: ["user_id", "recipient"], board_creator_profiles: ["user_id"], board_creator_availability: ["user_id"],
  board_saved_jobs: ["user_id"], board_alerts: ["email", "user_id"], board_company_logos: ["user_id"],
  board_post_drafts: ["user_id"], board_post_draft_optouts: ["user_id"], board_report_optouts: ["user_id"],
  board_results_email_optouts: ["email"], board_email_confirmations: ["user_id", "email"], board_job_reports: ["reporter_user_id"],
  board_invites: ["creator_user_id", "brand_user_id"], board_invite_blocks: ["user_id"],
  creator_portfolio_items: ["user_id"], creator_spaces: ["user_id"], creator_space_media: ["user_id"],
  creator_space_reports: ["user_id", "reporter_user_id"], community_reports: ["owner_user_id", "reporter_user_id"],
  creator_nudges: ["user_id"], creator_nudge_optouts: ["user_id"],
  email_subscribers: ["email", "user_id"], email_spotlights: ["creator_user_id"],
};
/** What a brand sees in place of the person on an application they sent. */
export const DELETED_APPLICANT = "Deleted account";

const files = (rows: { file: string | null }[], folder: string) => rows.flatMap(row => row.file && /^[a-z0-9]{32}\.[a-z]{3,4}$/.test(row.file) ? [`${folder}/${row.file}`] : []);

export async function deleteAccount(db: D1Database, bucket: R2Bucket, user: { id: string; email: string }, now = new Date().toISOString()) {
  const { id } = user, email = user.email.trim().toLowerCase();
  const list = async (sql: string) => (await db.prepare(sql).bind(id).all<{ file: string | null }>()).results;
  const [photos, videos, space, logos] = await Promise.all([
    list("SELECT photo_file AS file FROM board_creator_profiles WHERE user_id=?1 UNION ALL SELECT header_file FROM board_creator_profiles WHERE user_id=?1"),
    list("SELECT media_file AS file FROM creator_portfolio_items WHERE user_id=?"),
    list("SELECT file FROM creator_space_media WHERE user_id=?"), list("SELECT file FROM board_company_logos WHERE user_id=?"),
  ]);
  // Files first: if storage fails nothing else has changed, and trying again finds them all still listed.
  const stored = [...files(photos, "profile-media"), ...files(videos, "portfolio-media"), ...files(space, "space-media"), ...files(logos, "company-logos")];
  for (let at = 0; at < stored.length; at += 1000) await bucket.delete(stored.slice(at, at + 1000));

  const mine = "SELECT id FROM board_jobs WHERE submitter_user_id=?1";
  const byId = (sql: string) => db.prepare(sql).bind(id), byEmail = (sql: string) => db.prepare(sql).bind(email), both = (sql: string) => db.prepare(sql).bind(id, email);
  // One transaction. Rows found through the account's listings come before the listings lose their owner.
  await db.batch([
    // What the person sent and received as a creator.
    byId("DELETE FROM board_collabs WHERE user_id=?"),
    byId("DELETE FROM board_applications WHERE user_id=? AND status NOT IN ('sent','sending')"),
    db.prepare(`UPDATE board_applications SET profile_json=?2, message='', reply_email='', provider_id=NULL, user_id='deleted:' || lower(hex(randomblob(16))) WHERE user_id=?1`)
      .bind(id, JSON.stringify({ name: DELETED_APPLICANT })),
    byEmail("DELETE FROM board_application_drafts WHERE email=?"),
    ...["board_creator_profiles", "board_creator_availability", "board_saved_jobs", "creator_portfolio_items", "creator_spaces", "creator_space_media", "creator_nudges", "creator_nudge_optouts"]
      .map(table => byId(`DELETE FROM ${table} WHERE user_id=?`)),
    byId("DELETE FROM decision_scores WHERE subject_type='space' AND subject_id=?"),
    byId("DELETE FROM email_spotlights WHERE creator_user_id=?"),
    byId("DELETE FROM board_invites WHERE creator_user_id=?1 OR brand_user_id=?1"), byId("DELETE FROM board_invite_blocks WHERE user_id=?"),
    // Their listings. Hires a brand confirmed stay on the creators' profiles, without the name of who confirmed them.
    both(`UPDATE board_collabs SET recipient='', testimonial_name=NULL, testimonial_role=NULL, status=CASE status WHEN 'requested' THEN 'expired' ELSE status END
      WHERE job_id IN (${mine}) OR lower(trim(recipient))=?2`),
    both(`UPDATE board_applications SET recipient='' WHERE job_id IN (${mine}) OR lower(trim(recipient))=?2`),
    byId(`DELETE FROM board_application_drafts WHERE job_id IN (${mine})`), byId(`DELETE FROM board_held_approvals WHERE job_id IN (${mine})`),
    db.prepare(`UPDATE board_job_clarifications SET outcome='closed' WHERE outcome IS NULL AND job_id IN (${mine})`).bind(id),
    db.prepare(`UPDATE board_jobs SET status=CASE status WHEN 'rejected' THEN status ELSE 'closed' END, closing_at=CASE WHEN closing_at>?3 THEN ?3 ELSE closing_at END,
      submitter_user_id=NULL, submitter_email=NULL, application_email=NULL, application_url='', company_logo=NULL, review_notes='', description=replace(description, ?2, ''), updated_at=?3
      WHERE submitter_user_id=?1`).bind(id, email, now),
    // Left behind by listings from before accounts moved: an address with no account. Without it nothing can claim them again.
    byEmail("UPDATE board_jobs SET submitter_email=NULL WHERE lower(trim(submitter_email))=?"),
    byEmail("UPDATE board_jobs SET application_email=NULL WHERE lower(trim(application_email))=? AND status<>'published'"),
    ...["board_company_logos", "board_post_drafts", "board_post_draft_optouts", "board_report_optouts"].map(table => byId(`DELETE FROM ${table} WHERE user_id=?`)),
    both("DELETE FROM board_email_confirmations WHERE user_id=?1 OR email=?2"), byEmail("DELETE FROM board_results_email_optouts WHERE lower(email)=?"),
    // Reports about them go; reports they made stay for the review, without saying who made them.
    byId("DELETE FROM creator_space_reports WHERE user_id=?"), byId("DELETE FROM community_reports WHERE owner_user_id=?"),
    ...["creator_space_reports", "community_reports", "board_job_reports"].map(table => byId(`UPDATE ${table} SET reporter_user_id=NULL, reporter_key='deleted:' || id WHERE reporter_user_id=?`)),
    // Email lists, alerts and the account itself.
    both("DELETE FROM email_sends WHERE subscriber_id IN (SELECT id FROM email_subscribers WHERE user_id=?1 OR lower(email)=?2)"),
    both("DELETE FROM email_subscribers WHERE user_id=?1 OR lower(email)=?2"), both("DELETE FROM board_alerts WHERE user_id=?1 OR lower(email)=?2"),
    byEmail("DELETE FROM verifications WHERE instr(lower(identifier), ?1)>0 OR instr(lower(value), ?1)>0"),
    byId("DELETE FROM sessions WHERE user_id=?"), byId("DELETE FROM accounts WHERE user_id=?"), byId("DELETE FROM users WHERE id=?"),
  ]);
}

/** Apple asks apps that offer Sign in with Apple to end its authorization when the account is deleted. */
export async function revokeAppleAccess(db: D1Database, userId: string, client: { clientId: string; clientSecret: string }, fetcher: typeof fetch = fetch) {
  const row = await db.prepare("SELECT refresh_token, access_token FROM accounts WHERE user_id=? AND provider_id='apple' AND COALESCE(refresh_token, access_token) IS NOT NULL")
    .bind(userId).first<{ refresh_token: string | null; access_token: string | null }>();
  if (!row || !client.clientId || !client.clientSecret) return;
  const response = await fetcher("https://appleid.apple.com/auth/revoke", {
    method: "POST", signal: AbortSignal.timeout(8000), headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: client.clientId, client_secret: client.clientSecret, token: (row.refresh_token ?? row.access_token)!, token_type_hint: row.refresh_token ? "refresh_token" : "access_token" }),
  });
  await response.body?.cancel();
  if (!response.ok) throw new Error(`Apple refused to revoke the sign-in (${response.status})`);
}
