import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { Miniflare } from "miniflare";
import type { D1Database } from "@/cloudflare-env";
import { applyClicksByJob, applyDestination, clickDay, countableClick, recordApplyClick } from "./apply-clicks";
import { applyJobBoardMigrations } from "./test-migrations";
import { postingReport } from "../analytics/postings";
import { analyticsReport } from "../analytics/report";

const mf = new Miniflare({ modules: true, script: "export default { fetch() { return new Response('test'); } }", compatibilityDate: "2026-07-25", d1Databases: ["JOB_BOARD"] });
const db = await mf.getD1Database("JOB_BOARD") as unknown as D1Database;
const now = new Date("2026-12-06T16:00:00Z");
before(async () => { await applyJobBoardMigrations(db); });
after(async () => { await mf.dispose(); });
async function job(id: string, { status = "published", url = "https://brand.example/apply?tab=ugc", owner = "alice", closingAt = null as string | null } = {}) {
  await db.prepare(`INSERT INTO board_jobs(id,status,company,title,description,submitter_user_id,submitter_email,application_url,closing_at,created_at,updated_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?)`).bind(id, status, "Brand", `Listing ${id}`, "Description", owner, "brand@example.com", url, closingAt, now.toISOString(), now.toISOString()).run();
}
beforeEach(async () => {
  await db.prepare("DELETE FROM board_apply_clicks").run(); await db.prepare("DELETE FROM board_jobs").run();
  await job("live"); await job("pending", { status: "pending_review" }); await job("closed", { closingAt: "2026-12-01T00:00:00Z" });
});
const browser = (headers: Record<string, string> = {}, method = "GET") => new Request("https://ugc.community/go/live", { method, headers: { "user-agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 19_1 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1", ...headers } });

test("live listings redirect to the tagged brand link; others go back to the listing page", async () => {
  const live = await applyDestination(db, "live", now);
  assert.equal(live.live, true);
  const url = new URL(live.url);
  assert.equal(url.origin + url.pathname, "https://brand.example/apply");
  assert.equal(url.searchParams.get("tab"), "ugc");
  assert.equal(url.searchParams.get("utm_source"), "ugc.community");
  assert.equal(url.searchParams.get("utm_content"), "live");
  for (const id of ["pending", "closed", "missing"]) assert.deepEqual(await applyDestination(db, id, now), { url: `/jobs/${id}`, live: false }, id);
  await job("unsafe", { url: "javascript:alert(1)" });
  assert.deepEqual(await applyDestination(db, "unsafe", now), { url: "/jobs/unsafe", live: false });
});

test("people's clicks count; crawlers, unfurlers, prefetches and HEAD requests don't", () => {
  assert.equal(countableClick(browser()), true);
  for (const ua of ["Googlebot/2.1", "Mozilla/5.0 (compatible; Discordbot/2.0)", "facebookexternalhit/1.1", "Slackbot-LinkExpanding 1.0", "curl/8.7.1", "python-requests/2.32", "Mozilla/5.0 HeadlessChrome/131.0", "Chrome-Lighthouse", ""]) {
    assert.equal(countableClick(browser({ "user-agent": ua })), false, ua);
  }
  assert.equal(countableClick(browser({ "sec-purpose": "prefetch;prerender" })), false);
  assert.equal(countableClick(browser({ purpose: "prefetch" })), false);
  assert.equal(countableClick(browser({}, "HEAD")), false);
});

test("clicks add up per listing and local day, and reports show them", async () => {
  await recordApplyClick(db, "live", now);
  await recordApplyClick(db, "live", now);
  // 02:00 UTC is still the previous day in UTC-4.
  await recordApplyClick(db, "live", new Date("2026-12-06T02:00:00Z"));
  assert.equal(clickDay(new Date("2026-12-06T02:00:00Z")), "2026-12-05");
  const rows = await db.prepare("SELECT day, clicks FROM board_apply_clicks ORDER BY day").all<{ day: string; clicks: number }>();
  assert.deepEqual(rows.results.map(r => [r.day, r.clicks]), [["2026-12-05", 1], ["2026-12-06", 2]]);
  assert.deepEqual([...await applyClicksByJob(db, ["live", "pending"], "2026-12-06T05:00:00Z", now.toISOString())], [["live", 2]]);

  const posting = await postingReport(db, "alice", { days: 7 }, now);
  assert.equal(posting.current.sentToSite, 3);
  assert.equal(posting.jobs.find(j => j.id === "live")?.sentToSite, 3);
  assert.equal((await postingReport(db, "bob", { days: 7 }, now)).current.sentToSite, 0);

  const admin = await analyticsReport(db, 7, now);
  assert.equal(admin.sentToSite.current, 3);
  assert.deepEqual(admin.jobs.map(j => [j.id, j.clicks, j.sentToSite]), [["live", 0, 3]]);
  // 24 hours touch two local days, compared with the two before them.
  assert.deepEqual((await analyticsReport(db, 1, now)).sentToSite, { current: 3, previous: 0 });
  assert.deepEqual((await analyticsReport(db, 1, new Date(now.getTime() + 2 * 86400_000))).sentToSite, { current: 0, previous: 3 });
});
