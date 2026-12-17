import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { Miniflare } from "miniflare";
import type { D1Database } from "@/cloudflare-env";
import { applyJobBoardMigrations } from "./test-migrations";
import { recordApplyClick } from "./apply-clicks";
import { answerReport, outcomeSummary, reportEmail, reportForToken, reportToken, sendListingReports, verifyReportToken, type ReportMessage } from "./listing-reports";

const mf = new Miniflare({ modules: true, script: "export default { fetch() { return new Response('test'); } }", compatibilityDate: "2026-07-25", d1Databases: ["JOB_BOARD"] });
const db = await mf.getD1Database("JOB_BOARD") as unknown as D1Database;
const SECRET = "test-secret";
const now = new Date("2026-12-28T16:00:00Z");
const daysAgo = (days: number) => new Date(now.getTime() - days * 86400_000).toISOString();
before(async () => { await applyJobBoardMigrations(db); });
after(async () => { await mf.dispose(); });

async function user(id: string, name = "Dana Brand") {
  await db.prepare("INSERT INTO users (id, name, email, email_verified, created_at, updated_at) VALUES (?, ?, ?, 1, 0, 0)").bind(id, name, `${id}@brand.example`).run();
}
async function job(id: string, publishedDaysAgo: number, { owner = "poster" as string | null, status = "published", email = null as string | null } = {}) {
  await db.prepare(`INSERT INTO board_jobs (id, status, company, title, description, submitter_user_id, application_url, application_email, published_at, created_at, updated_at)
    VALUES (?, ?, 'Acme', ?, 'd', ?, 'https://acme.example/apply', ?, ?, ?, ?)`).bind(id, status, `Listing ${id}`, owner, email, daysAgo(publishedDaysAgo), daysAgo(publishedDaysAgo), daysAgo(publishedDaysAgo)).run();
}
beforeEach(async () => {
  for (const table of ["board_listing_reports", "board_report_optouts", "board_apply_clicks", "board_jobs", "users"]) await db.prepare(`DELETE FROM ${table}`).run();
  await user("poster");
});
const mailer = () => {
  const sent: ReportMessage[] = [];
  return { sent, send: async (message: ReportMessage) => { sent.push(message); } };
};

test("tokens are signed per listing", async () => {
  const token = await reportToken(SECRET, "job_1-a");
  assert.equal(await verifyReportToken(SECRET, token), "job_1-a");
  assert.equal(await verifyReportToken("other", token), null);
  assert.equal(await verifyReportToken(SECRET, token.replace("job_1-a", "job_2")), null);
  assert.equal(await verifyReportToken(SECRET, "nodot"), null);
});

test("two weeks in, account-posted listings get one email: server counts, the utm tip and the hire question", async () => {
  await job("due", 14.5);
  await job("week", 7.5);                      // no day-7 email any more
  await job("stale", 19);                      // missed the window: not sent late
  await job("imported", 14.5, { owner: null }); // no account: never emailed
  await job("rejected", 14.5, { status: "rejected" });
  await recordApplyClick(db, "due", new Date(daysAgo(10)));
  await recordApplyClick(db, "due", new Date(daysAgo(4)));
  const mail = mailer();
  const result = await sendListingReports(db, mail.send, SECRET, { now, postalAddress: "1 Main St" });
  assert.deepEqual([result.sent, result.failed], [1, 0]);
  const [message] = mail.sent;
  assert.equal(message.to, "poster@brand.example");
  assert.match(message.subject, /did you hire anyone\? \(Listing due\)/);
  assert.match(message.html, /Hi Dana, here’s how your listing did/);
  assert.match(message.text, /2 clicked through to your application page/);
  assert.match(message.text, /utm_source=ugc\.community \(utm_content=due\)/);
  assert.match(message.text, /Did you hire anyone through ugc\.community\?/);
  const token = await reportToken(SECRET, "due");
  assert.ok(message.text.includes(`/listing-report?token=${encodeURIComponent(token)}&answer=hired`));
  assert.match(message.text, /1 Main St/);
  assert.match(message.headers["List-Unsubscribe"], /^<https:\/\/ugc\.community\/api\/job-board\/listing-report\?token=due\./);
  assert.equal((await sendListingReports(db, mail.send, SECRET, { now })).sent, 0, "sent once");
});

test("email-apply listings lead with applications, not clicks", async () => {
  await job("emailed", 15, { email: "jobs@acme.example" });
  const mail = mailer();
  await sendListingReports(db, mail.send, SECRET, { now });
  assert.match(mail.sent[0].text, /0 applied by email/);
  assert.doesNotMatch(mail.sent[0].text, /utm_source/);
});

test("answers and stop links need a button press; stop covers every listing of the account", async () => {
  await job("two-weeks", 14.5);
  await sendListingReports(db, mailer().send, SECRET, { now });
  const token = await reportToken(SECRET, "two-weeks");
  assert.equal((await reportForToken(db, SECRET, token))?.outcome, null);
  assert.equal(await answerReport(db, SECRET, token, "hired", now), true);
  assert.equal((await reportForToken(db, SECRET, token))?.outcome, "hired");
  assert.equal(await answerReport(db, SECRET, "two-weeks.forged", "no", now), false);
  assert.deepEqual(await outcomeSummary(db, daysAgo(1), daysAgo(-1)), { asked: 1, hired: 1, notYet: 0, no: 0 });

  // Stop: no more emails for any of this account's listings.
  await job("next", 14.2);
  assert.equal(await answerReport(db, SECRET, token, "stop", now), true);
  assert.equal((await reportForToken(db, SECRET, token))?.stopped, 1);
  assert.equal((await sendListingReports(db, mailer().send, SECRET, { now })).sent, 0);
});

test("a rate-limit refusal leaves the rest for the next run; other failures are not retried", async () => {
  await job("a", 14.2); await job("b", 14.4);
  const throttled = await sendListingReports(db, async () => { throw Object.assign(new Error("limit"), { code: "E_RATE_LIMIT_EXCEEDED" }); }, SECRET, { now });
  assert.equal(throttled.status, "throttled");
  const failed = await sendListingReports(db, async () => { throw Object.assign(new Error("bad"), { code: "E_RECIPIENT_NOT_ALLOWED" }); }, SECRET, { now });
  assert.equal(failed.failed, 2);
  assert.equal((await sendListingReports(db, mailer().send, SECRET, { now })).sent, 0);
});

test("listings that went live before server click counts existed are skipped", async () => {
  await job("old", 14.5);
  const early = new Date("2026-12-17T12:00:00Z");
  await db.prepare("UPDATE board_jobs SET published_at=? WHERE id='old'").bind("2026-12-02T12:00:00.000Z").run();
  assert.equal((await sendListingReports(db, mailer().send, SECRET, { now: early })).sent, 0);
});

test("the day-14 report links quick-apply listings with applications to their applicant inbox", () => {
  const job = { id: "job-x", title: "Serum", company: "Acme", name: "Dana Lee" };
  const withApps = reportEmail(job, { sentToSite: 0, emailApplications: 3, opened: 10, emailApply: true }, "job-x.sig");
  assert.match(withApps.html, /href="https:\/\/ugc\.community\/dashboard\/postings\/job-x\/applicants"[^>]*>See your applicants</);
  assert.match(withApps.text, /See your applicants: https:\/\/ugc\.community\/dashboard\/postings\/job-x\/applicants/);
  assert.doesNotMatch(reportEmail(job, { sentToSite: 0, emailApplications: 0, opened: 10, emailApply: true }, "job-x.sig").html, /See your applicants/);
  assert.doesNotMatch(reportEmail(job, { sentToSite: 4, emailApplications: 0, opened: 10, emailApply: false }, "job-x.sig").html, /See your applicants/);
});
