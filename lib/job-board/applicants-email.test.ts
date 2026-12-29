import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { Miniflare } from "miniflare";
import type { D1Database } from "@/cloudflare-env";
import type { BoardJob } from "./model";
import { reviewJob, submitDirectJob } from "./store";
import { applyJobBoardMigrations } from "./test-migrations";
import { applicantsEmail, applicantsEmailReport, applicantsSubject, sendDueApplicantsEmails } from "./applicants-email";
import { markApplicantsViewed, setApplicantStatus } from "./applicant-inbox";
import { optOutOfResults, resultsToken } from "./results-email";

const mf = new Miniflare({ modules: true, script: "export default { fetch() { return new Response('test'); } }", compatibilityDate: "2026-07-25", d1Databases: ["JOB_BOARD"] });
const db = (await mf.getBindings<{ JOB_BOARD: D1Database }>()).JOB_BOARD;
const HOUR = 3600_000, DAY = 24 * HOUR;
const now = new Date("2026-12-18T12:00:00.000Z");
const at = (ms: number) => new Date(now.getTime() + ms).toISOString();
const options = { secret: "test-secret", postalAddress: "1 Test St" };
before(async () => { await applyJobBoardMigrations(db); });
after(async () => { await mf.dispose(); });
// Each test sees only its own listings.
beforeEach(async () => { await db.prepare("UPDATE board_jobs SET status='closed' WHERE status='published'").run(); });

let counter = 0;
async function listing({ email = "brand@example.com" } = {}) {
  counter++;
  const user = `applicants-brand-${counter}`;
  const id = await submitDirectJob(db, {
    contactEmail: email, company: `Brand ${counter}`, title: `Role ${counter}`, description: "Make a product video",
    compensationType: "cash", compensationText: "USD $100 per video", cashAmount: 100, deliverables: "One video", eligibility: "US",
    usageRights: "Organic 30 days", applicationUrl: "", applicationEmail: "apply@example.com", closingAt: at(30 * DAY),
  }, { id: user, email });
  const job = await db.prepare("SELECT * FROM board_jobs WHERE id=?").bind(id).first<BoardJob>();
  assert.ok(job);
  await reviewJob(db, { id, expectedUpdatedAt: job.updated_at, action: "publish", company: job.company, title: job.title, description: job.description,
    compensationType: job.compensation_type, compensationText: job.compensation_text, cashAmount: job.cash_amount, deliverables: job.deliverables,
    eligibility: job.eligibility, usageRights: job.usage_rights, applicationUrl: job.application_url, applicationEmail: "apply@example.com", closingAt: job.closing_at,
    campaignKey: `campaign-${id}`, notes: "", verified: true });
  return { id, user };
}
let applicationCounter = 0;
async function apply(jobId: string, ageMs: number, { name = `Creator ${applicationCounter + 1}`, status = "sent" } = {}) {
  applicationCounter++;
  const id = `app-${applicationCounter}`;
  await db.prepare(`INSERT INTO board_applications (id, job_id, user_id, recipient, reply_email, job_title, company, profile_json, message, status, created_at)
    VALUES (?, ?, ?, 'apply@example.com', 'creator@example.com', 'Role', 'Brand', ?, ?, ?, ?)`)
    .bind(id, jobId, `creator-${applicationCounter}`, JSON.stringify({ name, headline: "Skincare UGC creator", location: "Austin, TX" }), `Hi! I'm ${name} and I'd love to make this video.`, status, at(-ageMs)).run();
  return id;
}
const collect = () => {
  const sent: { to: string; subject: string; html: string; text: string; headers: Record<string, string> }[] = [];
  return { sent, send: async (message: (typeof sent)[number]) => { sent.push(message); } };
};

test("applications unseen for a day bring one email to the poster, linking the inbox", async () => {
  const job = await listing({ email: "poster@example.com" });
  await apply(job.id, 30 * HOUR, { name: "Ana Lima" });
  await apply(job.id, 2 * HOUR, { name: "Ben Ode" });
  const { sent, send } = collect();
  assert.deepEqual(await sendDueApplicantsEmails(db, send, options, now), { sent: 1, failed: 0, status: "ran" });
  assert.equal(sent[0].to, "poster@example.com");
  assert.equal(sent[0].subject, `2 creators applied to “${(await db.prepare("SELECT title FROM board_jobs WHERE id=?").bind(job.id).first<{ title: string }>())!.title}”`);
  assert.match(sent[0].html, new RegExp(`/dashboard/postings/${job.id}/applicants\\?utm_source=email&amp;utm_medium=email&amp;utm_campaign=new-applicants`));
  assert.match(sent[0].text, /Ana Lima/);
  assert.match(sent[0].text, /Ben Ode/);
  assert.match(sent[0].text, /Sign in as poster@example\.com/);
  assert.ok(sent[0].headers["List-Unsubscribe"]);
  assert.equal(sent[0].headers["X-Listing-ID"], job.id);
  // The same run again, or the next one, sends nothing.
  assert.equal((await sendDueApplicantsEmails(db, send, options, now)).sent, 0);
  assert.equal((await sendDueApplicantsEmails(db, send, options, new Date(now.getTime() + 10 * 60_000))).sent, 0);
  const logged = await db.prepare("SELECT unseen FROM board_applicants_emails WHERE job_id=?").bind(job.id).first<{ unseen: number }>();
  assert.equal(logged?.unseen, 2);
});

test("nothing is sent before an application has waited a day, or once the poster has seen it", async () => {
  const fresh = await listing();
  await apply(fresh.id, 20 * HOUR);
  const seen = await listing();
  await apply(seen.id, 30 * HOUR);
  await markApplicantsViewed(db, seen.id, now);
  const labelled = await listing();
  const app = await apply(labelled.id, 30 * HOUR);
  await setApplicantStatus(db, labelled.user, app, "shortlisted", now);
  const { sent, send } = collect();
  assert.equal((await sendDueApplicantsEmails(db, send, options, now)).status, "none-due");
  assert.equal(sent.length, 0);
});

test("failed, stale and closed-listing applications don't count; opt-out and the results email hold it back", async () => {
  const failed = await listing();
  await apply(failed.id, 30 * HOUR, { status: "failed" });
  const stale = await listing();
  await apply(stale.id, 15 * DAY);
  const closed = await listing();
  await apply(closed.id, 30 * HOUR);
  await db.prepare("UPDATE board_jobs SET status='closed' WHERE id=?").bind(closed.id).run();
  const optedOut = await listing({ email: "stop@example.com" });
  await apply(optedOut.id, 30 * HOUR);
  await optOutOfResults(db, options.secret, await resultsToken(options.secret, optedOut.id));
  const resulted = await listing();
  await apply(resulted.id, 30 * HOUR);
  await db.prepare("UPDATE board_jobs SET results_email_sent_at=? WHERE id=?").bind(at(-3 * HOUR), resulted.id).run();
  const { sent, send } = collect();
  assert.equal((await sendDueApplicantsEmails(db, send, options, now)).sent, 0);
  assert.equal(sent.length, 0);
  // A day after the results email, it goes out.
  assert.equal((await sendDueApplicantsEmails(db, send, options, new Date(now.getTime() + DAY))).sent, 1);
  assert.equal(sent[0].headers["X-Listing-ID"], resulted.id);
});

test("a later email needs three days and someone new; opening the inbox stops it", async () => {
  await db.prepare("DELETE FROM board_applicants_emails").run(); // The report below counts this test's sends only.
  const job = await listing();
  await apply(job.id, 30 * HOUR, { name: "First Person" });
  const { sent, send } = collect();
  assert.equal((await sendDueApplicantsEmails(db, send, options, now)).sent, 1);
  // Four days on, nobody new: nothing.
  const later = new Date(now.getTime() + 4 * DAY);
  assert.equal((await sendDueApplicantsEmails(db, send, options, later)).sent, 0);
  // Someone new a day after the first email: still not within three days of it.
  await apply(job.id, -DAY, { name: "Second Person" });
  assert.equal((await sendDueApplicantsEmails(db, send, options, new Date(now.getTime() + 2 * DAY))).sent, 0);
  assert.equal((await sendDueApplicantsEmails(db, send, options, later)).sent, 1);
  assert.match(sent[1].subject, /^2 creators applied/);
  // The poster opens the inbox: no more, even with time passing.
  await markApplicantsViewed(db, job.id, later);
  assert.equal((await sendDueApplicantsEmails(db, send, options, new Date(later.getTime() + 5 * DAY))).sent, 0);
  // Measured: one of the two emails was followed by an inbox visit within three days.
  assert.deepEqual(await applicantsEmailReport(db, at(-DAY), at(10 * DAY)), { sent: 2, opened: 1 });
});

test("a failed send releases the listing for the next run", async () => {
  const job = await listing();
  await apply(job.id, 30 * HOUR);
  const result = await sendDueApplicantsEmails(db, async () => { throw new Error("provider down"); }, options, now);
  assert.deepEqual(result, { sent: 0, failed: 1, status: "ran" });
  assert.equal((await db.prepare("SELECT applicants_email_at FROM board_jobs WHERE id=?").bind(job.id).first<{ applicants_email_at: string | null }>())?.applicants_email_at, null);
  const { sent, send } = collect();
  assert.equal((await sendDueApplicantsEmails(db, send, options, now)).sent, 1);
  assert.equal(sent.length, 1);
});

test("needs the secret and postal address", async () => {
  const { send } = collect();
  assert.equal((await sendDueApplicantsEmails(db, send, { secret: "", postalAddress: "1 Test St" }, now)).status, "not-configured");
  assert.equal((await sendDueApplicantsEmails(db, send, { secret: "s", postalAddress: " " }, now)).status, "not-configured");
});

test("content: one applicant by first name, five shown and the rest counted, everything escaped", () => {
  assert.equal(applicantsSubject("Short role", 1, "Ana"), "Ana applied to “Short role”");
  assert.equal(applicantsSubject("x".repeat(80), 3), `3 creators applied to “${"x".repeat(57)}…”`);
  const people = Array.from({ length: 7 }, (_, i) => ({ name: `<b>P${i}</b>`, headline: "", location: "", message: "m".repeat(300) }));
  const email = applicantsEmail({ jobId: "j1", title: "<Role>", unseen: 7, applicants: people, signInEmail: "a@b.co", origin: "https://ugc.community", optOutUrl: "https://ugc.community/out", postalAddress: "1 Test St" });
  assert.match(email.html, /7 creators are waiting/);
  assert.match(email.html, /and 2 more/);
  assert.equal((email.html.match(/&lt;b&gt;P\d&lt;\/b&gt;/g) ?? []).length, 5);
  assert.doesNotMatch(email.html, /<Role>|<b>P/);
  assert.match(email.html, /m{150}…/);
  assert.doesNotMatch(email.html, /m{170}/);
});

test("the email offers Featured only when the listing can still be featured", async () => {
  const plain = await listing(), featured = await listing();
  for (const job of [plain, featured]) await apply(job.id, 30 * HOUR);
  await db.prepare("UPDATE board_jobs SET featured_paid_at=?, featured_until=?, featured_amount_cents=9900, featured_spots=1 WHERE id=?").bind(at(-DAY), at(13 * DAY), featured.id).run();
  const { sent, send } = collect();
  assert.equal((await sendDueApplicantsEmails(db, send, options, now)).sent, 2);
  const html = (id: string) => sent.find(message => message.headers["X-Listing-ID"] === id)!.html;
  assert.match(html(plain.id), new RegExp(`postings\\?job=${plain.id}&amp;offer=featured&amp;utm_source=email`));
  assert.match(html(plain.id), /from \$99/);
  assert.doesNotMatch(html(featured.id), /offer=featured/);
});
