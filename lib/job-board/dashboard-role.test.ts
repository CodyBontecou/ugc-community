import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { Miniflare } from "miniflare";
import type { D1Database } from "@/cloudflare-env";
import { applyJobBoardMigrations } from "./test-migrations";
import { dashboardRole, posterJobStatus, posterSummary, setDashboardRole } from "./dashboard-role";

const mf = new Miniflare({ modules: true, script: "export default { fetch() { return new Response('test'); } }", compatibilityDate: "2026-07-25", d1Databases: ["JOB_BOARD"] });
const db = (await mf.getBindings<{ JOB_BOARD: D1Database }>()).JOB_BOARD;
before(() => applyJobBoardMigrations(db));
after(() => mf.dispose());

async function user(id: string) {
  const now = Date.now();
  await db.prepare("INSERT INTO users (id,name,email,email_verified,created_at,updated_at) VALUES (?,?,?,1,?,?)").bind(id, id, `${id}@example.com`, now, now).run();
}
async function job(id: string, userId: string, status = "pending_review", createdAt = new Date().toISOString(), closingAt: string | null = null) {
  await db.prepare(`INSERT INTO board_jobs (id,company,title,description,status,closing_at,submitter_user_id,submitter_email,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?)`).bind(id, "Brand", `Job ${id}`, "Brief", status, closingAt, userId, `${userId}@example.com`, createdAt, createdAt).run();
}

test("a new account with no activity is asked", async () => {
  await user("fresh");
  assert.deepEqual(await dashboardRole(db, "fresh"), { role: null, source: "unknown" });
  assert.deepEqual(await dashboardRole(db, "missing"), { role: null, source: "unknown" });
});

test("activity infers a side without saving it", async () => {
  await user("poster");
  await job("p1", "poster");
  assert.deepEqual(await dashboardRole(db, "poster"), { role: "brand", source: "inferred" });
  const row = await db.prepare("SELECT role, role_chosen_at FROM users WHERE id='poster'").first();
  assert.deepEqual(row, { role: "creator", role_chosen_at: null });

  await user("maker");
  await db.prepare("INSERT INTO board_creator_profiles (user_id,share_id,profile_json,updated_at) VALUES ('maker','share-maker','{}',?)")
    .bind(new Date().toISOString()).run();
  assert.deepEqual(await dashboardRole(db, "maker"), { role: "creator", source: "inferred" });
});

test("a choice is saved, wins over activity, and can be switched", async () => {
  await setDashboardRole(db, "fresh", "brand", 1000);
  assert.deepEqual(await dashboardRole(db, "fresh"), { role: "brand", source: "chosen" });
  await setDashboardRole(db, "poster", "creator");
  assert.deepEqual(await dashboardRole(db, "poster"), { role: "creator", source: "chosen" });
  await assert.rejects(setDashboardRole(db, "nobody", "creator"), /Account not found/);
  // @ts-expect-error unknown roles are refused at runtime too
  await assert.rejects(setDashboardRole(db, "fresh", "admin"), /Unknown dashboard role/);
});

test("the poster summary counts only the user's own listings, newest first", async () => {
  await user("owner");
  await job("o1", "owner", "published", "2026-12-01T00:00:00.000Z");
  await job("o2", "owner", "pending_review", "2026-12-03T00:00:00.000Z");
  await job("o3", "owner", "published", "2026-12-02T00:00:00.000Z", "2026-12-04T00:00:00.000Z");
  await job("x1", "poster", "published");
  const summary = await posterSummary(db, "owner", 2, "2026-12-05T00:00:00.000Z");
  assert.equal(summary.total, 3);
  assert.equal(summary.published, 1, "a published listing past its closing date is not live");
  assert.equal(summary.pending, 1);
  assert.deepEqual(summary.jobs.map(j => j.id), ["o2", "o3"]);
  assert.equal(posterJobStatus(summary.jobs[1], "2026-12-05T00:00:00.000Z"), "Closed");
  assert.deepEqual(await posterSummary(db, "fresh"), { total: 0, published: 0, pending: 0, jobs: [] });
});
