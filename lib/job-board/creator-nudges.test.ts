import { before, after, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { Miniflare } from "miniflare";
import type { D1Database } from "@/cloudflare-env";
import { applyJobBoardMigrations } from "./test-migrations";
import { saveCreatorProfile } from "./profiles";
import { nudgeAccountFor, nudgeToken, optBackIntoNudges, optOutOfNudges, profileNudgeEmail, sendDueCreatorNudges, showcaseNudgeEmail, verifyNudgeToken } from "./creator-nudges";

const mf = new Miniflare({ modules: true, script: "export default { fetch() { return new Response('test'); } }", compatibilityDate: "2026-07-25", d1Databases: ["JOB_BOARD"] });
const db = await mf.getD1Database("JOB_BOARD") as unknown as D1Database;
const SECRET = "test-secret";
const DAY = 86400_000;
const NOW = new Date("2026-12-20T12:00:00.000Z");
const options = { secret: SECRET, postalAddress: "1 Test St, Austin TX", origin: "https://ugc.community" };
const profile = { name: "Jamie Rivera", headline: "Skincare UGC creator", bio: "I make skincare demos.", location: "US", niches: "Skincare", availability: "", instagram: "https://instagram.com/jamie", tiktok: "", youtube: "", portfolio: "" };
type Mail = { to: string; subject: string; html: string; text: string; headers: Record<string, string> };
let mailbox: Mail[] = [];
const send = async (mail: Mail) => { mailbox.push(mail); };

async function user(id: string, daysAgo: number, extra: { role?: string; chosen?: boolean; verified?: boolean; status?: string } = {}) {
  const at = NOW.getTime() - daysAgo * DAY;
  await db.prepare("INSERT INTO users (id, name, email, email_verified, created_at, updated_at, role, role_chosen_at, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(id, `${id} name`, `${id}@example.com`, extra.verified === false ? 0 : 1, at, at, extra.role ?? "creator", extra.chosen ? at : null, extra.status ?? "active").run();
}
async function withProfile(id: string, daysAgo: number) {
  await saveCreatorProfile(db, id, { ...profile, searchable: true });
  await db.prepare("UPDATE board_creator_profiles SET created_at=? WHERE user_id=?").bind(new Date(NOW.getTime() - daysAgo * DAY).toISOString(), id).run();
}

before(async () => { await applyJobBoardMigrations(db); });
beforeEach(async () => {
  mailbox = [];
  for (const table of ["users", "board_creator_profiles", "creator_nudges", "creator_nudge_optouts", "creator_portfolio_items", "board_jobs", "email_subscribers"]) await db.prepare(`DELETE FROM ${table}`).run();
});
after(async () => { await mf.dispose(); });

test("profile nudge: 3+ days after sign-up, no profile, not a brand, once", async () => {
  await user("due", 4);
  await user("too-new", 1);
  await user("too-old", 45);
  await user("has-profile", 5); await withProfile("has-profile", 1);
  await user("brand-chosen", 5, { role: "brand", chosen: true });
  await user("brand-poster", 5);
  await db.prepare(`INSERT INTO board_jobs (id, status, company, title, description, submitter_user_id, submitter_email, created_at, updated_at) VALUES ('j1', 'pending_review', 'Acme', 'T', 'D', 'brand-poster', 'x@acme.test', ?1, ?1)`).bind(NOW.toISOString()).run();
  await user("brand-by-email", 5);
  await db.prepare(`INSERT INTO board_jobs (id, status, company, title, description, submitter_email, created_at, updated_at) VALUES ('j2', 'published', 'Acme', 'T', 'D', 'BRAND-BY-EMAIL@example.com', ?1, ?1)`).bind(NOW.toISOString()).run();
  await user("unverified", 5, { verified: false });
  await user("suspended", 5, { status: "suspended" });
  await user("opted-out", 5);
  await optOutOfNudges(db, SECRET, await nudgeToken(SECRET, "opted-out"));
  await user("stopped-all", 5);
  await db.prepare(`INSERT INTO email_subscribers (id, email, list, status, token, source, created_at, unsubscribed_at) VALUES ('s1', 'Stopped-All@example.com', 'jobs', 'unsubscribed', 'tok', 'feed', ?1, ?1)`).bind(NOW.toISOString()).run();

  const first = await sendDueCreatorNudges(db, send, options, NOW);
  assert.deepEqual(first, { profile: 1, showcase: 0, failed: 0, status: "ran" });
  assert.deepEqual(mailbox.map(mail => mail.to), ["due@example.com"]);
  const [mail] = mailbox;
  assert.match(mail.subject, /creator profile/);
  assert.match(mail.html, /Hi due,/);
  assert.match(mail.html, /apply-profile\?utm_source=email&amp;utm_medium=email&amp;utm_campaign=creator-profile/);
  assert.match(mail.html, /1 Test St/);
  assert.match(mail.headers["List-Unsubscribe"], /\/api\/job-board\/creator-nudges\?token=due\./);
  assert.equal(mail.headers["X-Creator-Nudge"], "profile");

  mailbox = [];
  assert.equal((await sendDueCreatorNudges(db, send, options, new Date(NOW.getTime() + DAY))).status, "none-due");
  assert.equal(mailbox.length, 0);
});

test("showcase nudge: 3+ days after the first save, names what's missing, skips complete profiles", async () => {
  await user("bare", 10); await withProfile("bare", 4);
  await user("photo-only", 10); await withProfile("photo-only", 4);
  await db.prepare("UPDATE board_creator_profiles SET photo_file='p.webp' WHERE user_id='photo-only'").run();
  await user("complete", 10); await withProfile("complete", 4);
  await db.prepare("UPDATE board_creator_profiles SET photo_file='p.webp', header_file='h.webp' WHERE user_id='complete'").run();
  await db.prepare(`INSERT INTO creator_portfolio_items (id, user_id, kind, url, platform, title, position, created_at, updated_at) VALUES ('v1', 'complete', 'link', 'https://youtu.be/x', 'youtube', 'V', 0, 0, 0)`).run();
  await user("hidden-video", 10); await withProfile("hidden-video", 4);
  await db.prepare("UPDATE board_creator_profiles SET photo_file='p.webp' WHERE user_id='hidden-video'").run();
  await db.prepare(`INSERT INTO creator_portfolio_items (id, user_id, kind, url, platform, title, position, hidden_at, created_at, updated_at) VALUES ('v2', 'hidden-video', 'link', 'https://youtu.be/y', 'youtube', 'V', 0, 1, 0, 0)`).run();
  await user("fresh", 10); await withProfile("fresh", 1);

  const result = await sendDueCreatorNudges(db, send, options, NOW);
  assert.deepEqual(result, { profile: 0, showcase: 3, failed: 0, status: "ran" });
  const byTo = Object.fromEntries(mailbox.map(mail => [mail.to, mail]));
  assert.deepEqual(Object.keys(byTo).sort(), ["bare@example.com", "hidden-video@example.com", "photo-only@example.com"]);
  assert.equal(byTo["bare@example.com"].subject, "Add your photo and videos to get picked by brands");
  assert.match(byTo["bare@example.com"].html, /Hi Jamie,/, "uses the profile name");
  assert.match(byTo["bare@example.com"].html, /Add a profile photo/);
  assert.equal(byTo["photo-only@example.com"].subject, "Add your best videos to get picked by brands");
  assert.doesNotMatch(byTo["photo-only@example.com"].html, /Add a profile photo/);
  assert.match(byTo["photo-only@example.com"].html, /dashboard\/portfolio\?utm_source=email/);
  assert.match(byTo["photo-only@example.com"].html, /ugc-creators\/jamie-rivera-/, "links the public profile");
});

test("a failed send releases the claim so the next run retries", async () => {
  await user("retry", 4);
  const failing = async () => { throw new Error("mail down"); };
  assert.deepEqual(await sendDueCreatorNudges(db, failing, options, NOW), { profile: 0, showcase: 0, failed: 1, status: "ran" });
  assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM creator_nudges").first<{ n: number }>())?.n, 0);
  assert.equal((await sendDueCreatorNudges(db, send, options, NOW)).profile, 1);
});

test("does nothing without the secret or the postal address", async () => {
  await user("due", 4);
  assert.equal((await sendDueCreatorNudges(db, send, { ...options, postalAddress: " " }, NOW)).status, "not-configured");
  assert.equal((await sendDueCreatorNudges(db, send, { ...options, secret: "" }, NOW)).status, "not-configured");
  assert.equal(mailbox.length, 0);
});

test("opt-out tokens: signed, per account, reversible", async () => {
  await user("abc", 4);
  const token = await nudgeToken(SECRET, "abc");
  assert.equal(await verifyNudgeToken(SECRET, token), "abc");
  assert.equal(await verifyNudgeToken("other", token), null);
  assert.equal(await verifyNudgeToken(SECRET, "abc.forged"), null);
  assert.equal(await verifyNudgeToken(SECRET, "nodot"), null);
  assert.equal(await optOutOfNudges(db, SECRET, "abc.forged"), false);
  assert.equal(await optOutOfNudges(db, SECRET, token), true);
  assert.deepEqual(await nudgeAccountFor(db, SECRET, token), { userId: "abc", email: "abc@example.com", optedOut: true });
  assert.equal(await optBackIntoNudges(db, SECRET, token), true);
  assert.equal((await nudgeAccountFor(db, SECRET, token))?.optedOut, false);
});

test("email copy escapes names and has a plain-text part", () => {
  const base = { origin: "https://ugc.community", optOutUrl: "https://ugc.community/email/creator-tips?token=t", postalAddress: "Addr" };
  const profileMail = profileNudgeEmail({ ...base, name: "<b>Eve</b> Smith", openJobs: 12 });
  assert.doesNotMatch(profileMail.html, /<b>Eve/);
  assert.match(profileMail.html, /12 open UGC jobs/);
  assert.match(profileMail.text, /Create my profile \(https:\/\/ugc\.community\/apply-profile/);
  const oneJob = profileNudgeEmail({ ...base, name: "", openJobs: 1 });
  assert.match(oneJob.html, /<p style="margin:0 0 16px">Hi,<\/p>/);
  assert.doesNotMatch(oneJob.html, /open UGC jobs/);
  const showcase = showcaseNudgeEmail({ ...base, name: "Ana", profileUrl: null, missing: { photo: true, header: true, videos: false } });
  assert.equal(showcase.subject, "Add a photo to get picked by brands");
  assert.doesNotMatch(showcase.html, /Add 3–5/);
});

test("campaign parameters go before the #fragment, and list items stay apart in plain text", () => {
  const mail = showcaseNudgeEmail({ origin: "https://ugc.community", optOutUrl: "u", postalAddress: "A", name: "Ana", profileUrl: null, missing: { photo: true, header: false, videos: true } });
  assert.match(mail.html, /apply-profile\?utm_source=email&amp;utm_medium=email&amp;utm_campaign=creator-showcase&amp;utm_content=photo#brand-kit-heading/);
  assert.match(mail.text, /utm_content=videos\)\n\nAdd a profile photo/);
});
