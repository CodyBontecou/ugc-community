import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { Miniflare } from "miniflare";
import type { D1Database } from "@/cloudflare-env";
import type { BoardJob } from "./model";
import { reviewJob, submitDirectJob } from "./store";
import { applyJobBoardMigrations } from "./test-migrations";
import { closingEmail, sendDueClosingEmails } from "./closing-email";
import { extendListing } from "./listing-actions";
import { optOutOfResults, resultsToken } from "./results-email";
import { agentReviewQueue } from "./agent-review";

const mf = new Miniflare({ modules: true, script: "export default { fetch() { return new Response('test'); } }", compatibilityDate: "2026-07-25", d1Databases: ["JOB_BOARD"] });
const db = (await mf.getBindings<{ JOB_BOARD: D1Database }>()).JOB_BOARD;
const DAY = 86400_000;
const at = (days: number) => new Date(Date.now() + days * DAY).toISOString();
const options = { secret: "test-secret", postalAddress: "1 Test St" };
before(async () => { await applyJobBoardMigrations(db); });
after(async () => { await mf.dispose(); });

let counter = 0;
/** A published listing that went live `liveFor` days ago and closes in `closesIn` days. */
async function listing({ email = "brand@example.com", closesIn = 1, liveFor = 14, applicationEmail = "" } = {}) {
  counter++;
  const user = `closing-brand-${counter}`;
  const id = await submitDirectJob(db, {
    contactEmail: email, company: `Brand ${counter}`, title: `Role ${counter}`, description: "Make a product video",
    compensationType: "cash", compensationText: "USD $100 per video", cashAmount: 100, deliverables: "One video", eligibility: "US",
    usageRights: "Organic 30 days", applicationUrl: "https://example.com/apply", applicationEmail, closingAt: at(30),
  }, { id: user, email });
  const job = await db.prepare("SELECT * FROM board_jobs WHERE id=?").bind(id).first<BoardJob>();
  assert.ok(job);
  await reviewJob(db, { id, expectedUpdatedAt: job.updated_at, action: "publish", company: job.company, title: job.title, description: job.description,
    compensationType: job.compensation_type, compensationText: job.compensation_text, cashAmount: job.cash_amount, deliverables: job.deliverables,
    eligibility: job.eligibility, usageRights: job.usage_rights, applicationUrl: job.application_url, applicationEmail, closingAt: job.closing_at,
    campaignKey: `campaign-${id}`, notes: "", verified: true });
  await db.prepare("UPDATE board_jobs SET closing_at=?, published_at=? WHERE id=?").bind(at(closesIn), at(-liveFor), id).run();
  return { id, user };
}
/** Pushes every other listing's closing date far out, so a test only sees its own listings. */
const clearOthers = (...keep: string[]) => db.prepare(`UPDATE board_jobs SET closing_at=? WHERE status='published' AND id NOT IN (${keep.map(() => "?").join(",") || "''"})`)
  .bind(at(60), ...keep).run();
const collect = () => {
  const sent: { to: string; subject: string; html: string; text: string; headers: Record<string, string> }[] = [];
  return { sent, send: async (message: (typeof sent)[number]) => { sent.push(message); } };
};

test("a listing closing within two days gets one reminder with its numbers and an extend link", async () => {
  await clearOthers();
  const soon = await listing({ email: "soon@example.com", closesIn: 1 });
  await listing({ email: "later@example.com", closesIn: 5 });
  await db.prepare("INSERT INTO board_apply_clicks (job_id, day, clicks) VALUES (?, ?, 7)").bind(soon.id, at(-1).slice(0, 10)).run();
  const { sent, send } = collect();
  const first = await sendDueClosingEmails(db, send, options);
  assert.equal(first.sent, 1);
  assert.deepEqual(sent.map(m => m.to), ["soon@example.com"]);
  assert.match(sent[0].subject, /closes on/);
  assert.match(sent[0].html, /utm_campaign=listing-closing/);
  assert.match(sent[0].html, /dashboard\/postings\?job=[^"]+#listing-actions/);
  assert.match(sent[0].text, /7 apply clicks/);
  assert.ok(sent[0].headers["List-Unsubscribe"]);
  assert.equal(sent[0].headers["X-Listing-ID"], soon.id);
  assert.equal((await sendDueClosingEmails(db, send, options)).sent, 0, "once per closing date");
  const logged = await db.prepare("SELECT closing_at FROM board_closing_emails WHERE job_id=?").bind(soon.id).all<{ closing_at: string }>();
  assert.equal(logged.results.length, 1, "the send is recorded for measurement");
});

test("an extended listing gets its own reminder before the new date, and the extension shows in the report", async () => {
  await clearOthers();
  const { id, user } = await listing({ email: "extend@example.com", closesIn: 1 });
  const { sent, send } = collect();
  assert.equal((await sendDueClosingEmails(db, send, options)).sent, 1);
  const { closingAt } = await extendListing(db, id, user);
  assert.equal((await sendDueClosingEmails(db, send, options)).sent, 0, "the new date is two weeks out");
  assert.equal((await sendDueClosingEmails(db, send, options, new Date(Date.parse(closingAt) - DAY))).sent, 1, "near the new date");
  const report = await db.prepare(`SELECT COUNT(*) AS sent, SUM(j.closing_at > e.closing_at) AS extended
    FROM board_closing_emails e JOIN board_jobs j ON j.id=e.job_id WHERE e.job_id=?`).bind(id).first<{ sent: number; extended: number }>();
  assert.deepEqual({ ...report }, { sent: 2, extended: 1 });
});

test("no reminder for brand-new, closed, unpublished or featured listings", async () => {
  await clearOthers();
  await listing({ email: "fresh@example.com", closesIn: 1, liveFor: 1 });
  await listing({ email: "closed@example.com", closesIn: -1 });
  const pending = await listing({ email: "pending@example.com", closesIn: 1 });
  await db.prepare("UPDATE board_jobs SET status='pending_review' WHERE id=?").bind(pending.id).run();
  const featured = await listing({ email: "featured@example.com", closesIn: 1 });
  await db.prepare("UPDATE board_jobs SET featured_paid_at=?, featured_until=? WHERE id=?").bind(at(-10), at(1), featured.id).run();
  const featureEnded = await listing({ email: "ended@example.com", closesIn: 1 });
  await db.prepare("UPDATE board_jobs SET featured_paid_at=?, featured_until=? WHERE id=?").bind(at(-20), at(-6), featureEnded.id).run();
  const { sent, send } = collect();
  await sendDueClosingEmails(db, send, options);
  assert.deepEqual(sent.map(m => m.to), ["ended@example.com"], "only the listing whose feature already ended");
});

test("the reminder respects the listing-email opt-out and needs the postal address", async () => {
  await clearOthers();
  const { id } = await listing({ email: "quiet@example.com", closesIn: 1 });
  assert.equal((await sendDueClosingEmails(db, async () => {}, { secret: "s", postalAddress: "" })).status, "not-configured");
  assert.ok(await optOutOfResults(db, "test-secret", await resultsToken("test-secret", id)));
  const { sent, send } = collect();
  await sendDueClosingEmails(db, send, options);
  assert.equal(sent.length, 0);
});

test("a failed send is released for the next run and not recorded", async () => {
  await clearOthers();
  const { id } = await listing({ email: "flaky@example.com", closesIn: 1 });
  const failed = await sendDueClosingEmails(db, async () => { throw new Error("down"); }, options);
  assert.equal(failed.failed, 1);
  const row = await db.prepare("SELECT closing_email_for FROM board_jobs WHERE id=?").bind(id).first<{ closing_email_for: string | null }>();
  assert.equal(row?.closing_email_for, null);
  assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM board_closing_emails WHERE job_id=?").bind(id).first<{ n: number }>())?.n, 0);
  assert.equal((await sendDueClosingEmails(db, async () => {}, options)).sent, 1);
});

test("email-apply listings show applications; the subject shortens long titles", () => {
  const email = closingEmail({ jobId: "j1", title: "A".repeat(80), closingAt: "2026-12-18T12:00:00.000Z", results: { impressions: 120, views: 40, applyClicks: 9, applications: 3 },
    emailApply: true, origin: "https://ugc.community", optOutUrl: "https://ugc.community/x", postalAddress: "1 Test St" });
  assert.match(email.subject, /^“A{57}…” closes on December 18$/);
  assert.match(email.text, /3 applications and 40 views/);
  assert.match(email.html, /Friday, December 18/);
});

test("the review queue leaves out published listings past their closing date", async () => {
  await clearOthers();
  const open = await listing({ closesIn: 3 });
  const expired = await listing({ closesIn: -1 });
  const ids = (await agentReviewQueue(db)).jobs.map(job => String(job.id));
  assert.ok(ids.includes(open.id));
  assert.ok(!ids.includes(expired.id));
});
