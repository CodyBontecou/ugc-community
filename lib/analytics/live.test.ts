import { before, after, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { Miniflare } from "miniflare";
import type { D1Database } from "@/cloudflare-env";
import { liveVisitors } from "./live";
import { applyJobBoardMigrations } from "../job-board/test-migrations";
const mf = new Miniflare({ modules: true, script: "export default { fetch() { return new Response('test'); } }", compatibilityDate: "2026-07-25", d1Databases: ["JOB_BOARD"] });
const db = await mf.getD1Database("JOB_BOARD") as unknown as D1Database;
const now = new Date("2026-12-05T16:00:00Z");
const ago = (minutes: number) => new Date(now.getTime() - minutes * 60_000).toISOString();
before(async () => { await applyJobBoardMigrations(db); });
after(async () => { await mf.dispose(); });
beforeEach(async () => { await db.prepare("DELETE FROM analytics_events").run(); });
async function event(session: string, path: string, minutesAgo: number, origin = "browser") {
  await db.prepare(`INSERT INTO analytics_events(id,session_id,name,path,source,device,origin,occurred_at,received_at) VALUES(?,?,?,?,?,?,?,?,?)`)
    .bind(crypto.randomUUID(), session, "page_view", path, "direct", "desktop", origin, ago(minutesAgo), ago(minutesAgo)).run();
}

test("counts sessions active in the last five minutes and places each on its latest page", async () => {
  await event("a", "/", 4); await event("a", "/jobs", 1);
  await event("b", "/jobs", 2);
  await event("c", "/privacy", 3);
  await event("d", "/", 12);            // active in the last 30 minutes only
  await event("e", "/", 45);            // too old for either window
  await event("f", "/", 1, "server");   // server outcomes are not visitors
  await event("g", "/", -1);            // received after the check time
  const live = await liveVisitors(db, now);
  assert.equal(live.active, 3);
  assert.equal(live.last30, 4);
  assert.deepEqual(live.pages, [{ path: "/jobs", sessions: 2 }, { path: "/privacy", sessions: 1 }]);
  assert.equal(live.lastEventAt, ago(-1));
  assert.equal(live.checkedAt, now.toISOString());
});

test("an empty site reports zero and no last event", async () => {
  const live = await liveVisitors(db, now);
  assert.deepEqual({ ...live, checkedAt: "" }, { active: 0, last30: 0, pages: [], lastEventAt: null, checkedAt: "" });
});
