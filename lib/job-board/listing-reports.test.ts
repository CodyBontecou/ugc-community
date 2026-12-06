import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { Miniflare } from "miniflare";
import type { D1Database } from "@/cloudflare-env";
import { applyJobBoardMigrations } from "./test-migrations";
import { recordApplyClick } from "./apply-clicks";
import { answerReport, outcomeSummary, reportForToken, reportToken, sendListingReports, verifyReportToken, type ReportMessage } from "./listing-reports";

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

test("a week in, account-posted listings get one stats email with server counts and the utm tip", async () => {
  await job("week", 7.5);
  await job("fresh", 3);                      // too early
  await job("stale", 12);                     // missed the window: not sent late
  await job("imported", 7.5, { owner: null }); // no account: never emailed
  await job("rejected", 7.5, { status: "rejected" });
  await recordApplyClick(db, "week", new Date(daysAgo(5)));
  await recordApplyClick(db, "week", new Date(daysAgo(4)));
  const mail = mailer();
  const result = await sendListingReports(db, mail.send, SECRET, { now, postalAddress: "1 Main St" });
  assert.deepEqual([result.stats, result.outcome, result.failed], [1, 0, 0]);
  const [message] = mail.sent;
  assert.equal(message.to, "poster@brand.example");
  assert.match(message.subject, /2 creators went to your application page \(Listing week\)/);
  assert.match(message.html, /Hi Dana/);
  assert.match(message.text, /2 clicked through to your application page/);
  assert.match(message.text, /utm_source=ugc\.community \(utm_content=week\)/);
  assert.match(message.text, /1 Main St/);
  assert.match(message.headers["List-Unsubscribe"], /^<https:\/\/ugc\.community\/api\/job-board\/listing-report\?token=week\./);
  assert.equal((await sendListingReports(db, mail.send, SECRET, { now })).stats, 0, "sent once");
});

test("email-apply listings lead with applications, not clicks", async () => {
  await job("emailed", 8, { email: "jobs@acme.example" });
  const mail = mailer();
  await sendListingReports(db, mail.send, SECRET, { now });
  assert.match(mail.sent[0].subject, /0 creators applied/);
  assert.doesNotMatch(mail.sent[0].text, /utm_source/);
});

test("two weeks in, the poster is asked once; answers and stop links need a button press", async () => {
  await job("two-weeks", 14.5);
  const mail = mailer();
  const result = await sendListingReports(db, mail.send, SECRET, { now });
  assert.equal(result.outcome, 1);
  const message = mail.sent[0];
  assert.match(message.subject, /Did you hire anyone for Listing two-weeks\?/);
  const token = await reportToken(SECRET, "two-weeks");
  assert.ok(message.text.includes(`/listing-report?token=${encodeURIComponent(token)}&answer=hired`));

  assert.equal((await reportForToken(db, SECRET, token))?.outcome, null);
  assert.equal(await answerReport(db, SECRET, token, "hired", now), true);
  assert.equal((await reportForToken(db, SECRET, token))?.outcome, "hired");
  assert.equal(await answerReport(db, SECRET, "two-weeks.forged", "no", now), false);
  assert.deepEqual(await outcomeSummary(db, daysAgo(1), daysAgo(-1)), { statsSent: 0, asked: 1, hired: 1, notYet: 0, no: 0 });

  // Stop: no more emails for any of this account's listings.
  await job("next", 7.5);
  assert.equal(await answerReport(db, SECRET, token, "stop", now), true);
  assert.equal((await reportForToken(db, SECRET, token))?.stopped, 1);
  assert.equal((await sendListingReports(db, mail.send, SECRET, { now })).stats, 0);
});

test("a rate-limit refusal leaves the rest for the next run; other failures are not retried", async () => {
  await job("a", 7.2); await job("b", 7.4);
  const throttled = await sendListingReports(db, async () => { throw Object.assign(new Error("limit"), { code: "E_RATE_LIMIT_EXCEEDED" }); }, SECRET, { now });
  assert.equal(throttled.status, "throttled");
  const failed = await sendListingReports(db, async () => { throw Object.assign(new Error("bad"), { code: "E_RECIPIENT_NOT_ALLOWED" }); }, SECRET, { now });
  assert.equal(failed.failed, 2);
  assert.equal((await sendListingReports(db, mailer().send, SECRET, { now })).stats, 0);
});

test("listings that went live before server click counts existed are skipped", async () => {
  await job("old", 7.5);
  const early = new Date("2026-12-10T12:00:00Z");
  await db.prepare("UPDATE board_jobs SET published_at=? WHERE id='old'").bind("2026-12-02T12:00:00.000Z").run();
  assert.equal((await sendListingReports(db, mailer().send, SECRET, { now: early })).stats, 0);
});
