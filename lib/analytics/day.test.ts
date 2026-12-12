import { before, after, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { Miniflare } from "miniflare";
import type { D1Database } from "@/cloudflare-env";
import { analyticsDayReport, buildSessions, reportDay, shiftDay } from "./day";
import { writeEvents } from "./store";
import type { EventBatch } from "./model";
import { applyJobBoardMigrations } from "../job-board/test-migrations";
const mf = new Miniflare({ modules: true, script: "export default { fetch() { return new Response('test'); } }", compatibilityDate: "2026-07-25", d1Databases: ["JOB_BOARD"] });
const db = await mf.getD1Database("JOB_BOARD") as unknown as D1Database;
// 2026-10-25 12:00 in Puerto Rico (UTC−4).
const now = new Date("2026-10-25T16:00:00.000Z");
before(async () => { await applyJobBoardMigrations(db); });
after(async () => { await mf.dispose(); });
beforeEach(async () => {
  for (const table of ["analytics_events", "board_applications", "email_subscribers", "board_saved_jobs", "board_apply_clicks", "board_jobs", "users"]) await db.prepare(`DELETE FROM ${table}`).run();
});
type Name = EventBatch["events"][number]["name"];
async function visit(at: string, events: { name: Name; path?: string; properties?: EventBatch["events"][number]["properties"] }[], source: EventBatch["source"] = "google") {
  const when = new Date(at);
  await writeEvents(db, { consent: "default", sessionId: crypto.randomUUID(), source, device: "mobile", events: events.map((e, i) => ({ id: crypto.randomUUID(), name: e.name, path: e.path || "/", properties: e.properties || {}, occurredAt: new Date(when.getTime() + i * 1000).toISOString() })) }, new Date(when.getTime() + events.length * 1000));
}

test("days must be real Puerto Rico dates within retention and not in the future", () => {
  assert.equal(reportDay("2026-10-25", now), "2026-10-25");
  assert.equal(reportDay("2026-10-24", now), "2026-10-24");
  for (const value of ["2026-10-26", "2026-02-30", "2026-13-01", "20261025", "2026-10-25' OR 1=1", "2026-06-01", undefined]) assert.equal(reportDay(value, now), null, String(value));
  // 03:00 UTC is still the previous day in Puerto Rico.
  assert.equal(reportDay("2026-10-26", new Date("2026-10-26T03:00:00Z")), null);
  assert.equal(shiftDay("2026-11-01", -1), "2026-10-31");
});

test("a day covers its own local hours, compares with the same hours before, and lists what happened", async () => {
  // In the day (local 08:30) and just outside it on both sides (local 23:30 the night before, and tomorrow is in the future).
  await visit("2026-10-25T12:30:00Z", [{ name: "page_view", path: "/jobs" }, { name: "job_brief_open", path: "/jobs", properties: { jobId: "job-1" } }, { name: "apply_click", path: "/jobs", properties: { jobId: "job-1" } }]);
  await visit("2026-10-25T13:00:00Z", [{ name: "page_view", path: "/" }], "direct");
  await visit("2026-10-25T03:30:00Z", [{ name: "page_view", path: "/" }]);
  await visit("2026-10-24T12:00:00Z", [{ name: "page_view", path: "/" }]);
  await db.prepare(`INSERT INTO board_jobs(id,status,company,title,description,submitter_user_id,submitter_email,created_at,updated_at) VALUES
    ('job-1','published','Acme','Skincare reel','desc','poster','p@example.com','2026-10-25T05:00:00.000Z','2026-10-25T05:00:00.000Z'),
    ('job-0','published','Acme','Old listing','desc','poster','p@example.com','2026-10-25T03:00:00.000Z','2026-10-25T03:00:00.000Z')`).run();
  await db.prepare(`INSERT INTO board_applications(id,job_id,user_id,recipient,reply_email,job_title,company,profile_json,message,status,created_at) VALUES
    ('a1','job-1','u1','b@example.com','c@example.com','Skincare reel','Acme','{}','hi','sent','2026-10-25T14:00:00.000Z'),
    ('a2','job-1','u2','b@example.com','c@example.com','Skincare reel','Acme','{}','hi','failed','2026-10-25T14:00:00.000Z')`).run();
  await db.prepare("INSERT INTO users (id,name,email,email_verified,created_at,updated_at,role,status) VALUES ('u9','New Person','n@example.com',0,?,?,'creator','active')")
    .bind(Date.parse("2026-10-25T10:00:00Z"), Date.parse("2026-10-25T10:00:00Z")).run();
  await db.prepare("INSERT INTO board_apply_clicks(job_id,day,clicks) VALUES ('job-1','2026-10-25',4),('job-1','2026-10-24',1)").run();
  const report = await analyticsDayReport(db, "2026-10-25", {}, now);
  assert.equal(report.partial, true); assert.equal(report.nextDay, null); assert.equal(report.previousDay, "2026-10-24");
  assert.equal(report.startsAt, "2026-10-25T04:00:00.000Z"); assert.equal(report.endsAt, now.toISOString());
  assert.equal(report.current.sessions, 2); assert.equal(report.current.applyClicks, 1);
  // The day before is compared over the same hours (04:00–16:00 UTC), which includes its 12:00 visit.
  assert.equal(report.previous.sessions, 1);
  assert.equal(report.hourly.length, 24); assert.equal(report.hourly[8].pageviews, 1); assert.equal(report.hourly[9].pageviews, 1);
  assert.deepEqual(report.outcomes.jobs.map(j => j.id), ["job-1"]);
  assert.deepEqual(report.outcomes.applications, [{ jobId: "job-1", title: "Skincare reel", company: "Acme", count: 1 }]);
  assert.deepEqual(report.outcomes.accounts.map(a => a.name), ["New Person"]);
  assert.equal(report.sentToSite.current, 4); assert.equal(report.sentToSite.previous, 1);
  // Only the session that opened a brief is engaged; asking for all shows the bounce too.
  assert.equal(report.sessions.total, 2); assert.equal(report.sessions.engaged, 1);
  assert.deepEqual(report.sessions.shown[0].steps.map(s => s.label), ["/jobs", "Opened brief: Skincare reel", "Clicked apply: Skincare reel"]);
  assert.equal(report.sessions.shown[0].applied, true);
  assert.equal((await analyticsDayReport(db, "2026-10-25", { allSessions: true }, now)).sessions.shown.length, 2);
  const yesterday = await analyticsDayReport(db, "2026-10-24", {}, now);
  assert.equal(yesterday.partial, false); assert.equal(yesterday.nextDay, "2026-10-25"); assert.equal(yesterday.endsAt, "2026-10-25T04:00:00.000Z");
  assert.equal(yesterday.current.sessions, 2);
});

test("journeys collapse repeats and skip noisy events", () => {
  const row = (name: string, path: string, at: string, properties = "{}") => ({ session_id: "s", name, path, source: "direct", device: "desktop", properties, occurred_at: at });
  const [session] = buildSessions([
    row("page_view", "/", "2026-10-25T12:00:00Z"), row("page_view", "/", "2026-10-25T12:00:01Z"),
    row("page_engagement", "/", "2026-10-25T12:00:02Z", '{"seconds":12}'), row("navigation_click", "/", "2026-10-25T12:00:03Z", '{"destination":"jobs"}'),
    row("page_view", "/jobs", "2026-10-25T12:00:04Z"),
  ], new Map());
  assert.deepEqual(session.steps.map(s => s.label), ["/", "Followed link: jobs", "/jobs"]);
  assert.equal(session.pages, 3); assert.equal(session.seconds, 12); assert.equal(session.engaged, true);
});
