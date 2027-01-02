import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { Miniflare } from "miniflare";
import type { D1Database, R2Bucket } from "@/cloudflare-env";
import { applyJobBoardMigrations } from "@/lib/job-board/test-migrations";
import { claimOrphanedListings } from "@/lib/job-board/relink";
import { listApplicants } from "@/lib/job-board/applicant-inbox";
import { deleteAccount, PERSONAL_COLUMNS, revokeAppleAccess } from "./delete-account";

const mf = new Miniflare({ modules: true, script: "export default { fetch() { return new Response('test'); } }", compatibilityDate: "2026-07-25", d1Databases: ["JOB_BOARD"], r2Buckets: ["CREATOR_MEDIA"] });
const { JOB_BOARD: db, CREATOR_MEDIA: bucket } = await mf.getBindings<{ JOB_BOARD: D1Database; CREATOR_MEDIA: R2Bucket }>();
const NOW = "2026-12-10T12:00:00.000Z", LATER = "2027-06-01T00:00:00.000Z", FILE = (letter: string) => `${letter.repeat(32)}.png`;
const PERSON = { id: "gone-id", email: "Gone@People.test" }, OTHER = { id: "other-id", email: "other@people.test" };

/** Inserts a row, filling every other required column with something its CHECK allows. */
async function row(table: string, values: Record<string, unknown>) {
  const columns = (await db.prepare(`PRAGMA table_info(${table})`).all<{ name: string; type: string; notnull: number; dflt_value: string | null; pk: number }>()).results;
  const filled: Record<string, unknown> = { ...values };
  for (const column of columns) if (!(column.name in filled) && (column.notnull || column.pk) && column.dflt_value === null) filled[column.name] = /INT|REAL/.test(column.type) ? 1 : `${table}-${values.key ?? crypto.randomUUID()}`;
  delete filled.key;
  const names = Object.keys(filled);
  await db.prepare(`INSERT INTO ${table} (${names.join(",")}) VALUES (${names.map(() => "?").join(",")})`).bind(...names.map(name => filled[name])).run();
}
const tables = async () => (await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name NOT LIKE 'd1_%'").all<{ name: string }>()).results.map(table => table.name);

async function seed(user: { id: string; email: string }, letter: string, rival: string) {
  const { id } = user, email = user.email.toLowerCase(), user_id = id;
  await row("users", { id, email, name: `Person ${id}` });
  await row("sessions", { user_id, token: `token-${id}` });
  await row("accounts", { user_id, provider_id: "apple", refresh_token: `refresh-${id}` });
  await row("verifications", { identifier: `sign-in-otp-${email}`, value: "x" });
  for (const [job, status] of [["live", "published"], ["queue", "pending_review"], ["no", "rejected"]] as const) await row("board_jobs", {
    id: `${id}-${job}`, status, company: "Acme", title: "Serum video", description: `Write to ${email} first`, submitter_user_id: id, submitter_email: user.email, application_email: email,
    application_url: "", closing_at: LATER, company_logo: FILE(letter), published_at: status === "published" ? NOW : null,
  });
  await row("board_creator_profiles", { user_id, share_id: `share-${id}`, profile_json: JSON.stringify({ name: `Person ${id}` }), photo_file: FILE(letter), header_file: null });
  await row("board_application_drafts", { job_id: `${id}-live`, email, profile_json: "{}" });
  await row("board_creator_availability", { user_id }); await row("board_saved_jobs", { user_id, job_id: `${rival}-live` });
  await row("board_alerts", { user_id, email }); await row("board_company_logos", { user_id, file: FILE(letter) });
  for (const table of ["board_post_drafts", "board_post_draft_optouts", "board_report_optouts", "board_invite_blocks", "creator_spaces", "creator_nudge_optouts"]) await row(table, { user_id });
  await row("creator_nudges", { user_id }).catch(() => row("creator_nudges", { user_id, kind: "profile" }));
  await row("board_results_email_optouts", { email }); await row("board_email_confirmations", { user_id, email });
  await row("board_job_reports", { job_id: `${rival}-live`, reporter_user_id: id, reporter_key: `user:${id}`, reason: "scam" });
  await row("creator_portfolio_items", { user_id, kind: "link", media_file: FILE(letter) }); await row("creator_space_media", { user_id, kind: "upload", file: FILE(letter) });
  await row("creator_space_reports", { reason: "spam", user_id: rival, reporter_user_id: id, reporter_key: `user:${id}` }); await row("community_reports", { subject_type: "testimonial", owner_user_id: rival, reporter_user_id: id, reporter_key: `user:${id}` });
  await row("email_subscribers", { id: `sub-${id}`, user_id, email, list: "jobs", status: "subscribed" }); await row("email_sends", { subscriber_id: `sub-${id}`, status: "sent" });
  await row("email_spotlights", { creator_user_id: id });
  for (const folder of ["profile-media", "portfolio-media", "space-media", "company-logos"]) await bucket.put(`${folder}/${FILE(letter)}`, "x");
}

before(async () => {
  await applyJobBoardMigrations(db);
  await seed(PERSON, "a", OTHER.id); await seed(OTHER, "b", PERSON.id);
  for (const [creator, brand] of [[PERSON, OTHER], [OTHER, PERSON]] as const) {
    await row("board_applications", { id: `app-${creator.id}`, job_id: `${brand.id}-live`, user_id: creator.id, recipient: brand.email.toLowerCase(), reply_email: creator.email.toLowerCase(), job_title: "Serum video", company: "Acme", profile_json: JSON.stringify({ name: `Person ${creator.id}`, tiktok: "https://tiktok.com/@x" }), message: `Hi from ${creator.email}`, status: "sent", brand_status: "hired", created_at: NOW });
    await row("board_collabs", { application_id: `app-${creator.id}`, user_id: creator.id, job_id: `${brand.id}-live`, recipient: brand.email.toLowerCase(), status: "confirmed", testimonial: "Great work", testimonial_name: `Person ${brand.id}` });
    await row("board_invites", { job_id: `${brand.id}-live`, creator_user_id: creator.id, brand_user_id: brand.id });
  }
  await row("board_applications", { id: "app-unsent", job_id: `${OTHER.id}-queue`, user_id: PERSON.id, recipient: OTHER.email, reply_email: PERSON.email, profile_json: "{}", message: "x", status: "failed", created_at: NOW });
});
after(async () => { await mf.dispose(); });

test("every column that can point at a person is covered by account deletion", async () => {
  const found: Record<string, string[]> = {};
  for (const table of await tables()) {
    const columns = (await db.prepare(`PRAGMA table_info(${table})`).all<{ name: string }>()).results.map(column => column.name)
      .filter(name => /(^|_)user_id$|(^|_)email$|^recipient$/.test(name) && name !== "jobs_email") // jobs_email is a yes/no flag;
    if (columns.length) found[table] = columns.sort();
  }
  const covered = Object.fromEntries(Object.entries(PERSONAL_COLUMNS).map(([table, columns]) => [table, [...columns].sort()]));
  // A new table or column holding a person: handle it in deleteAccount, add it to PERSONAL_COLUMNS, and seed it above.
  assert.deepEqual(found, covered);
});

test("Apple's authorization is ended with the stored refresh token", async () => {
  const sent: { url: string; body: string }[] = [];
  const fetcher = (ok: boolean) => (async (url: string, init: RequestInit) => { sent.push({ url, body: String(init.body) }); return new Response(null, { status: ok ? 200 : 400 }); }) as unknown as typeof fetch;
  await revokeAppleAccess(db, PERSON.id, { clientId: "community.ugc.web", clientSecret: "jwt" }, fetcher(true));
  assert.equal(sent[0].url, "https://appleid.apple.com/auth/revoke");
  assert.match(sent[0].body, /token=refresh-gone-id&token_type_hint=refresh_token/);
  await assert.rejects(revokeAppleAccess(db, PERSON.id, { clientId: "a", clientSecret: "b" }, fetcher(false)));
  await revokeAppleAccess(db, "no-apple", { clientId: "a", clientSecret: "b" }, fetcher(false));
});

test("a storage failure leaves the account as it was", async () => {
  const broken = { delete: async () => { throw new Error("R2 is down"); } } as unknown as R2Bucket;
  await assert.rejects(deleteAccount(db, broken, PERSON, NOW));
  assert.ok(await db.prepare("SELECT 1 FROM users WHERE id=?").bind(PERSON.id).first());
});

test("deleting an account leaves nothing that points at the person, and nobody else's data changes", async () => {
  await deleteAccount(db, bucket, PERSON, NOW);
  for (const table of await tables()) {
    const text = JSON.stringify((await db.prepare(`SELECT * FROM ${table}`).all()).results).toLowerCase();
    // Listing ids in this test contain the account's id; the real ones are random.
    const left = text.replaceAll(/gone-id-(live|queue|no)|app-gone-id/g, "");
    assert.ok(!left.includes("gone-id") && !left.includes("gone@people.test"), `${table} still has the person: ${left.slice(0, 400)}`);
  }
  assert.deepEqual((await bucket.list()).objects.map(object => object.key).sort(), ["company-logos", "portfolio-media", "profile-media", "space-media"].map(folder => `${folder}/${FILE("b")}`));
  assert.equal((await db.prepare("SELECT status FROM board_jobs WHERE id='other-id-live'").first<{ status: string }>())?.status, "published");
  for (const table of ["users", "sessions", "accounts", "board_creator_profiles", "creator_spaces", "email_subscribers", "board_alerts"]) assert.equal((await db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first<{ n: number }>())?.n, 1, table);
});

test("their listings are closed for good, and a new account with the same address doesn't get them back", async () => {
  const jobs = (await db.prepare("SELECT id, status, closing_at, description FROM board_jobs WHERE id LIKE 'gone-id-%' ORDER BY id").all<{ id: string; status: string; closing_at: string; description: string }>()).results;
  assert.deepEqual(jobs.map(job => [job.id, job.status, job.closing_at]), [["gone-id-live", "closed", NOW], ["gone-id-no", "rejected", NOW], ["gone-id-queue", "closed", NOW]]);
  assert.equal(jobs[0].description, "Write to  first");
  assert.equal(await claimOrphanedListings(db, { id: "new-account", email: PERSON.email, emailVerified: true }), 0);
});

test("the brand still counts the application but sees nobody, and a confirmed hire stays without the brand's name", async () => {
  const { applicants, counts } = await listApplicants(db, "other-id-live");
  assert.equal(counts.hired, 1);
  assert.deepEqual([applicants[0].name, applicants[0].message, applicants[0].replyHref, applicants[0].links], ["Deleted account", "", "", []]);
  assert.equal(await db.prepare("SELECT 1 FROM board_applications WHERE id='app-unsent'").first(), null);
  const hires = (await db.prepare("SELECT user_id, status, testimonial, testimonial_name FROM board_collabs").all()).results;
  assert.deepEqual(hires, [{ user_id: "other-id", status: "confirmed", testimonial: "Great work", testimonial_name: null }]);
});
