import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { Miniflare } from "miniflare";
import type { D1Database } from "@/cloudflare-env";
import { applyJobBoardMigrations } from "../job-board/test-migrations";
import { EMAIL_CAMPAIGNS } from "../email-list/lists";
import { emailCampaign } from "./browser";
import { emailVisits } from "./email-visits";
import { analyticsReport } from "./report";
import { analyticsDayReport } from "./day";
import { batchSchema, type EventBatch } from "./model";
import { writeEvents } from "./store";

const mf = new Miniflare({ modules: true, script: "export default { fetch() { return new Response('test'); } }", compatibilityDate: "2026-07-25", d1Databases: ["JOB_BOARD"] });
const db = await mf.getD1Database("JOB_BOARD") as unknown as D1Database;
const now = new Date("2026-12-28T15:00:00.000Z"), end = "2026-12-28T16:00:00.000Z", start = "2026-12-28T14:00:00.000Z";
type Event = Pick<EventBatch["events"][number], "name" | "properties">;
const visit = (events: Event[]) => writeEvents(db, batchSchema.parse({ consent: "default", sessionId: crypto.randomUUID(), source: "email", device: "desktop",
  events: events.map((event, i) => ({ ...event, id: crypto.randomUUID(), path: "/jobs/:id", occurredAt: new Date(now.getTime() - 60_000 + i * 1000).toISOString() })) }), now);
const landing = (email: "monday-jobs" | "listing-live"): Event[] => [{ name: "page_view", properties: { email } }, { name: "job_brief_open", properties: { jobId: "j" } }];
before(async () => { await applyJobBoardMigrations(db); });
beforeEach(async () => { await db.prepare("DELETE FROM analytics_events").run(); });
after(async () => { await mf.dispose(); });

test("only our own email campaigns are recorded", () => {
  assert.equal(emailCampaign("?utm_source=email&utm_medium=email&utm_campaign=monday-jobs&utm_content=listing"), "monday-jobs");
  assert.equal(emailCampaign("utm_source=email&utm_medium=email&utm_campaign=listing-live"), "listing-live");
  assert.equal(emailCampaign("?utm_medium=email&utm_campaign=maya@example.com"), undefined);
  assert.equal(emailCampaign("?utm_medium=social&utm_campaign=monday-jobs"), undefined);
  assert.equal(emailCampaign(""), undefined);
});

test("every campaign our emails link with is known to analytics", () => {
  const source = execFileSync("grep", ["-rhE", "--include=*.ts", "--exclude=*.test.ts", "utm_campaign=|CAMPAIGN\\b.*= ", "lib/job-board", "lib/email-list", "lib/changelog"], { encoding: "utf8" });
  const used = [...source.matchAll(/utm_medium=email&(?:amp;)?utm_campaign=([a-z-]+)|const CAMPAIGN = "([a-z-]+)"/g)].map(match => match[1] || match[2]);
  assert.ok(used.length > 10);
  for (const name of used) assert.ok((EMAIL_CAMPAIGNS as readonly string[]).includes(name), `${name} is missing from EMAIL_CAMPAIGNS`);
});

test("scanner hits are split from people, per email, and don't count as engaged", async () => {
  await visit([...landing("monday-jobs"), { name: "web_vital", properties: { metric: "LCP", value: 900, sample: "a" } }]);
  await visit(landing("monday-jobs"));
  await visit([...landing("monday-jobs"), { name: "page_engagement", properties: { seconds: 12 } }, { name: "apply_click", properties: { jobId: "j", destination: "external" } }]);
  await visit([...landing("listing-live"), { name: "page_engagement", properties: { seconds: 3 } }]);
  assert.deepEqual(await emailVisits(db, start, end), [
    { email: "listing-live", people: 1, noActivity: 0, applied: 0 },
    { email: "monday-jobs", people: 1, noActivity: 2, applied: 1 },
  ]);
  assert.deepEqual(await emailVisits(db, end, "2026-12-29T00:00:00.000Z"), []);
  const report = await analyticsReport(db, 7, new Date(end));
  assert.deepEqual(report.sources.find(row => row.label === "email"), { label: "email", events: 4, sessions: 4, engaged: 2 });
  const day = await analyticsDayReport(db, "2026-12-28", {}, new Date(end));
  assert.deepEqual([day.sessions.total, day.sessions.engaged], [4, 2], "the single-day report agrees");
});
