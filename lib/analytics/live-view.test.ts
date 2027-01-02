import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { Miniflare } from "miniflare";
import type { D1Database } from "@/cloudflare-env";
import { readLiveSnapshot } from "./live-view";
import { dayBounds, hourOf } from "./live-snapshot.mjs";
import { applyJobBoardMigrations } from "../job-board/test-migrations";

const mf = new Miniflare({ modules: true, script: "export default { fetch() { return new Response('test'); } }", compatibilityDate: "2026-07-25", d1Databases: ["JOB_BOARD"] });
const db = await mf.getD1Database("JOB_BOARD") as unknown as D1Database;
// 01:30 on Dec 8 in UTC is still Dec 7, 21:30 in Puerto Rico (UTC−4).
const now = new Date("2026-12-08T01:30:00Z");
let sequence = 0;
async function event(session: string, name: string, at: string, props: Record<string, unknown> = {}, source = "direct") {
  await db.prepare(`INSERT INTO analytics_events(id,session_id,name,path,source,device,origin,occurred_at,received_at,properties,sequence) VALUES(?,?,?,?,?,?,?,?,?,?,?)`)
    .bind(crypto.randomUUID(), session, name, "/jobs", source, "mobile", "browser", at, at, JSON.stringify(props), ++sequence).run();
}
async function job(id: string, status: string, createdAt: string) {
  await db.prepare(`INSERT INTO board_jobs(id,status,company,title,description,created_at,updated_at,published_at) VALUES(?,?,?,?,?,?,?,?)`)
    .bind(id, status, "Acme", `Role ${id}`, "Make videos", createdAt, createdAt, status === "published" ? createdAt : null).run();
}
before(async () => {
  await applyJobBoardMigrations(db);
  await job("live", "published", "2026-12-01T12:00:00Z");
  await job("wait", "pending_review", "2026-12-07T20:00:00Z");
  await event("a", "page_view", "2026-12-07T05:00:00Z");                 // Dec 7 01:00 PR: today
  await event("a", "apply_click", "2026-12-07T05:02:00Z", { jobId: "live", destination: "external" }, "internal");
  await event("b", "page_view", "2026-12-07T00:00:00Z", {}, "google");   // Dec 6 20:00 PR: yesterday, before 21:30
  await event("d", "page_view", "2026-12-07T03:00:00Z", {}, "google");   // Dec 6 23:00 PR: yesterday after 21:30, not compared
  await event("c", "page_view", "2026-12-08T01:00:00Z", {}, "chatgpt");  // Dec 7 21:00 PR: today
  await db.prepare("INSERT INTO users(id,name,email,email_verified,created_at,updated_at) VALUES('u1','U','u@example.com',1,?,?)")
    .bind(Date.parse("2026-12-07T15:00:00Z"), Date.parse("2026-12-07T15:00:00Z")).run();
});
after(async () => { await mf.dispose(); });

test("days follow Puerto Rico time, not UTC", () => {
  const { today, yday, week } = dayBounds(now, "America/Puerto_Rico");
  assert.equal(today.toISOString(), "2026-12-07T04:00:00.000Z");
  assert.equal(yday.toISOString(), "2026-12-06T04:00:00.000Z");
  assert.equal(week.toISOString(), "2026-11-30T04:00:00.000Z");
  assert.equal(hourOf("2026-12-08T01:00:00Z", "America/Puerto_Rico"), 21);
});

test("reads the Rex view's snapshot from D1 in one batch", async () => {
  const snap = await readLiveSnapshot(db, now);
  assert.equal(snap.today.visitors, 2);
  assert.equal(snap.yday.visitors, 1);
  assert.equal(snap.today.applyClicks, 1);
  assert.equal(snap.today.signups, 1);
  assert.equal(snap.hourly[1], 1);
  assert.equal(snap.hourly[21], 1);
  assert.deepEqual(snap.review.map(j => j.id), ["wait"]);
  assert.deepEqual(snap.postings.map(p => [p.id, p.today.clicks]), [["live", 1]]);
  assert.equal(snap.clicks[0].job, "Acme — Role live");
  assert.equal(snap.signups[0].email, "u@example.com");
  // Only sessions behind apply clicks travel in `sessions`.
  assert.deepEqual(Object.keys(snap.sessions), ["a"]);
  assert.equal(typeof snap.readMs, "number");
});

test("an approved listing waiting on the brand leaves the review list until it changes", async () => {
  const review = async () => (await readLiveSnapshot(db, now)).review.map(j => j.id);
  await db.prepare("INSERT INTO board_held_approvals(job_id,job_updated_at,review_json,created_at) SELECT id,updated_at,'{}',updated_at FROM board_jobs WHERE id='wait'").run();
  assert.deepEqual(await review(), []);
  await db.prepare("UPDATE board_held_approvals SET job_updated_at='2026-12-01T00:00:00Z'").run();
  assert.deepEqual(await review(), ["wait"], "the approval was for an older version");
  await db.prepare("DELETE FROM board_held_approvals").run();
});
