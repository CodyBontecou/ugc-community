import { before, after, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { Miniflare } from "miniflare";
import type { D1Database } from "@/cloudflare-env";
import { applyJobBoardMigrations } from "./test-migrations";
import {
  draftFunnel, draftReminderEmail, hasContent, markDraftPosted, openDraft, optBackIntoReminders, optOutOfReminders, parseDraftFields,
  reminderAccountFor, reminderToken, saveDraft, sendDueDraftReminders, verifyReminderToken, type DraftFields,
} from "./post-drafts";

const mf = new Miniflare({ modules: true, script: "export default { fetch() { return new Response('test'); } }", compatibilityDate: "2026-07-25", d1Databases: ["JOB_BOARD"] });
const db = await mf.getD1Database("JOB_BOARD") as unknown as D1Database;
const SECRET = "test-secret";
const HOUR = 3600_000, DAY = 24 * HOUR;
const NOW = new Date("2026-12-20T12:00:00.000Z");
const ago = (ms: number) => new Date(NOW.getTime() - ms).toISOString();
const options = { secret: SECRET, postalAddress: "1 Test St, Austin TX", replyTo: "jobs@ugc.community", origin: "https://ugc.community" };
type Mail = { to: string; replyTo: string; subject: string; html: string; text: string; headers: Record<string, string> };
let mailbox: Mail[] = [];
const send = async (mail: Mail) => { mailbox.push(mail); };
const fields = (company: string, title: string): DraftFields => [["contactEmail", ""], ["company", company], ["title", title], ["minAge", "18"], ["languages", "English"], ["closingDate", "2027-01-19"]];

async function user(id: string, extra: { verified?: boolean; status?: string } = {}) {
  const at = NOW.getTime() - 5 * DAY;
  await db.prepare("INSERT INTO users (id, name, email, email_verified, created_at, updated_at, role, status) VALUES (?, ?, ?, ?, ?, ?, 'brand', ?)")
    .bind(id, `${id} Person`, `${id}@example.com`, extra.verified === false ? 0 : 1, at, at, extra.status ?? "active").run();
}
async function draft(id: string, editedAgo: number, company = "Acme", title = "3 TikToks for our serum") {
  assert.equal(await saveDraft(db, id, fields(company, title), ago(editedAgo)), true);
}

before(async () => { await applyJobBoardMigrations(db); });
beforeEach(async () => {
  mailbox = [];
  for (const table of ["users", "board_post_drafts", "board_post_draft_optouts", "board_jobs", "email_subscribers"]) await db.prepare(`DELETE FROM ${table}`).run();
});
after(async () => { await mf.dispose(); });

test("draft fields: only form-shaped pairs, and only drafts with something typed", () => {
  assert.deepEqual(parseDraftFields([["title", "Hi"], ["niches", "beauty"], ["niches", "food"]]), [["title", "Hi"], ["niches", "beauty"], ["niches", "food"]]);
  assert.equal(parseDraftFields("nope"), null);
  assert.equal(parseDraftFields([["bad name", "x"]]), null);
  assert.equal(parseDraftFields([["1title", "x"]]), null);
  // Numbered fields: the example video rows. Rejecting them made every save from the live form fail with 400 (Dec 9–14).
  assert.deepEqual(parseDraftFields([["exampleVideo1", "https://www.tiktok.com/@a/video/1"], ["exampleVideoNote1", ""]]), [["exampleVideo1", "https://www.tiktok.com/@a/video/1"], ["exampleVideoNote1", ""]]);
  assert.equal(parseDraftFields([["title", 3]]), null);
  assert.equal(parseDraftFields([["description", "x".repeat(12_001)]]), null);
  assert.equal(hasContent([["minAge", "18"], ["languages", "English"], ["company", "  "]]), false);
  assert.equal(hasContent([["description", "We sell socks"]]), true);
});

test("saving keeps one open draft per account, and posting closes it", async () => {
  await user("b1");
  assert.equal(await saveDraft(db, "b1", [["minAge", "18"]], ago(3 * HOUR)), false, "defaults only: nothing saved");
  await draft("b1", 3 * HOUR, "Acme", "First title");
  await draft("b1", 2 * HOUR, "Acme", "Second title");
  const rows = (await db.prepare("SELECT * FROM board_post_drafts").all<{ title: string; created_at: string; updated_at: string }>()).results;
  assert.equal(rows.length, 1);
  assert.equal(rows[0].title, "Second title");
  assert.equal(rows[0].created_at, ago(3 * HOUR));
  assert.equal(rows[0].updated_at, ago(2 * HOUR));
  assert.deepEqual((await openDraft(db, "b1"))?.fields, fields("Acme", "Second title"));

  await markDraftPosted(db, "b1", "job-1", ago(HOUR));
  assert.equal(await openDraft(db, "b1"), null);
  const posted = await db.prepare("SELECT fields, posted_job_id FROM board_post_drafts").first<{ fields: string | null; posted_job_id: string }>();
  assert.deepEqual(posted, { fields: null, posted_job_id: "job-1" });

  // A save that was in flight during the submission doesn't reopen it...
  assert.equal(await saveDraft(db, "b1", fields("Acme", "Second title"), new Date(Date.parse(ago(HOUR)) + 5_000).toISOString()), false);
  // ...but a new listing later starts a new draft.
  await draft("b1", 30 * 60_000, "Acme", "Next campaign");
  assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM board_post_drafts").first<{ n: number }>())?.n, 2);
  assert.equal((await openDraft(db, "b1"))?.fields.find(([name]) => name === "title")?.[1], "Next campaign");
});

test("reminder: once, a day after the last edit, only to those who can be emailed", async () => {
  await user("due"); await draft("due", 25 * HOUR, "Useful Goods", "Socks UGC");
  await user("fresh"); await draft("fresh", 3 * HOUR);
  await user("stale"); await draft("stale", 20 * DAY);
  await user("posted-since"); await draft("posted-since", 26 * HOUR);
  await db.prepare(`INSERT INTO board_jobs (id, status, company, title, description, submitter_user_id, submitter_email, created_at, updated_at) VALUES ('j1', 'pending_review', 'Acme', 'T', 'D', 'posted-since', 'x@acme.test', ?1, ?1)`).bind(ago(25 * HOUR)).run();
  await user("unverified", { verified: false }); await draft("unverified", 25 * HOUR);
  await user("suspended", { status: "suspended" }); await draft("suspended", 25 * HOUR);
  await user("opted-out"); await draft("opted-out", 25 * HOUR);
  await optOutOfReminders(db, SECRET, await reminderToken(SECRET, "opted-out"));
  await user("stopped-all"); await draft("stopped-all", 25 * HOUR);
  await db.prepare(`INSERT INTO email_subscribers (id, email, list, status, token, source, created_at, unsubscribed_at) VALUES ('s1', 'Stopped-All@example.com', 'jobs', 'unsubscribed', 'tok', 'feed', ?1, ?1)`).bind(ago(DAY)).run();

  assert.deepEqual(await sendDueDraftReminders(db, send, options, NOW), { sent: 1, failed: 0, status: "ran" });
  assert.deepEqual(mailbox.map(mail => mail.to), ["due@example.com"]);
  const [mail] = mailbox;
  assert.equal(mail.subject, "Finish your listing: Socks UGC");
  assert.equal(mail.replyTo, "jobs@ugc.community");
  assert.match(mail.html, /Hi due,/);
  assert.match(mail.html, /“Socks UGC” for Useful Goods/);
  assert.match(mail.html, /post-job\?utm_source=email&amp;utm_medium=email&amp;utm_campaign=post-draft&amp;utm_content=finish/);
  assert.match(mail.html, /1 Test St, Austin TX/);
  assert.match(mail.headers["List-Unsubscribe"], /^<https:\/\/ugc\.community\/api\/job-board\/post-drafts\/reminders\?token=due\./);
  assert.equal(mail.headers["List-Unsubscribe-Post"], "List-Unsubscribe=One-Click");
  assert.match(mail.text, /Finish my listing \(https:\/\/ugc\.community\/post-job\?/);

  // Once per draft, even after more edits: two days on, only "fresh" (now a day old) gets one.
  await draft("due", 30 * HOUR);
  mailbox = [];
  assert.deepEqual(await sendDueDraftReminders(db, send, options, new Date(NOW.getTime() + 2 * DAY)), { sent: 1, failed: 0, status: "ran" });
  assert.deepEqual(mailbox.map(mail => mail.to), ["fresh@example.com"]);
});

test("reminder: a failed send is released for the next run; nothing sends without a postal address", async () => {
  await user("b1"); await draft("b1", 25 * HOUR);
  assert.equal((await sendDueDraftReminders(db, send, { ...options, postalAddress: " " }, NOW)).status, "not-configured");
  const failing = async () => { throw new Error("provider down"); };
  assert.deepEqual(await sendDueDraftReminders(db, failing, options, NOW), { sent: 0, failed: 1, status: "ran" });
  assert.equal((await db.prepare("SELECT reminder_sent_at FROM board_post_drafts").first<{ reminder_sent_at: string | null }>())?.reminder_sent_at, null);
  assert.deepEqual(await sendDueDraftReminders(db, send, options, NOW), { sent: 1, failed: 0, status: "ran" });
});

test("old drafts lose their fields after 30 days, keeping the row", async () => {
  await user("b1"); await draft("b1", 31 * DAY);
  await sendDueDraftReminders(db, send, options, NOW);
  const row = await db.prepare("SELECT fields, created_at FROM board_post_drafts").first<{ fields: string | null; created_at: string }>();
  assert.equal(row?.fields, null);
  assert.equal(row?.created_at, ago(31 * DAY));
  assert.equal(mailbox.length, 0);
});

test("opt-out links are signed per account and can be undone", async () => {
  await user("b1");
  const token = await reminderToken(SECRET, "b1");
  assert.equal(await verifyReminderToken(SECRET, token), "b1");
  assert.equal(await verifyReminderToken(SECRET, `b2.${token.split(".")[1]}`), null);
  assert.equal(await verifyReminderToken("other-secret", token), null);
  assert.equal(await optOutOfReminders(db, SECRET, "b1.forged"), false);
  assert.equal(await optOutOfReminders(db, SECRET, token), true);
  assert.deepEqual(await reminderAccountFor(db, SECRET, token), { userId: "b1", email: "b1@example.com", optedOut: true });
  assert.equal(await optBackIntoReminders(db, SECRET, token), true);
  assert.equal((await reminderAccountFor(db, SECRET, token))?.optedOut, false);
});

test("funnel: started, posted on their own, reminded, won back within 7 days", async () => {
  for (const id of ["own", "back", "late", "waiting", "open"]) await user(id);
  await draft("own", 3 * DAY); await markDraftPosted(db, "own", "j-own", ago(2 * DAY));
  for (const id of ["back", "late", "waiting", "open"]) await draft(id, 20 * DAY);
  await db.prepare("UPDATE board_post_drafts SET reminder_sent_at=? WHERE user_id IN ('back', 'late')").bind(ago(19 * DAY)).run();
  await db.prepare("UPDATE board_post_drafts SET reminder_sent_at=? WHERE user_id='waiting'").bind(ago(2 * DAY)).run();
  await markDraftPosted(db, "back", "j-back", ago(17 * DAY));
  await markDraftPosted(db, "late", "j-late", ago(5 * DAY));
  const funnel = await draftFunnel(db, NOW);
  assert.deepEqual({ ...funnel, open: funnel.open.map(row => row.userId).sort() },
    { started: 5, posted: 3, postedWithoutReminder: 1, reminded: 3, wonBack: 1, waiting: 1, open: ["open", "waiting"] });
});

test("the email without a title or company still reads right", () => {
  const mail = draftReminderEmail({ name: "", company: null, title: null, origin: "https://ugc.community", replyTo: "jobs@ugc.community", optOutUrl: "https://ugc.community/x", postalAddress: "1 Test St" });
  assert.equal(mail.subject, "Your job listing is almost ready");
  assert.match(mail.html, /Hi,<\/p>/);
  assert.match(mail.html, /You started a job listing on ugc\.community/);
});
