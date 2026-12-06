import { before, after, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { Miniflare } from "miniflare";
import type { D1Database } from "@/cloudflare-env";
import { applyJobBoardMigrations } from "../job-board/test-migrations";
import { batchSchema, type EventBatch } from "../analytics/model";
import { writeEvents, writeServerEvent } from "../analytics/store";
import { DESIGN_EXPERIMENT, EXPERIMENT_COOKIE, EXPERIMENT_SCRIPT, requestArm } from "./design";
import { compare, experimentReport, METRICS, normalCdf, type ArmCounts } from "./report";

const mf = new Miniflare({ modules: true, script: "export default { fetch() { return new Response('test'); } }", compatibilityDate: "2026-07-25", d1Databases: ["JOB_BOARD"] });
const db = await mf.getD1Database("JOB_BOARD") as unknown as D1Database;
const now = new Date("2026-12-10T16:00:00.000Z");

function batch(arm: EventBatch["arm"], events: { name: EventBatch["events"][number]["name"]; properties?: EventBatch["events"][number]["properties"] }[], sessionId = crypto.randomUUID()): EventBatch {
  return { consent: true, sessionId, source: "direct", device: "desktop", arm, events: events.map(event => ({ id: crypto.randomUUID(), name: event.name, path: "/", properties: event.properties || {}, occurredAt: now.toISOString() })) };
}
const counts = (sessions: number, value: number): ArmCounts => ({ sessions, pageviews: 0, seconds: 0, engaged: value, scrolled: 0, searched: 0, briefs: 0, applyClicks: 0, formStarts: 0, profiles: 0, applications: 0, jobs: 0 });

before(async () => { await applyJobBoardMigrations(db); });
after(async () => { await mf.dispose(); });
beforeEach(async () => { await db.prepare("DELETE FROM analytics_events").run(); });

test("batches accept only known arms", () => {
  assert.equal(batchSchema.safeParse(batch("glaze", [{ name: "page_view" }])).success, true);
  assert.equal(batchSchema.safeParse(batch(undefined, [{ name: "page_view" }])).success, true);
  assert.equal(batchSchema.safeParse({ ...batch("glaze", [{ name: "page_view" }]), arm: "neon" }).success, false);
});

test("server outcomes read the arm only from a cookie for the current experiment", () => {
  const cookie = (value: string) => new Headers({ cookie: `other=1; ${EXPERIMENT_COOKIE}=${value}` });
  assert.equal(requestArm(cookie(`${DESIGN_EXPERIMENT.key}.glaze`)), DESIGN_EXPERIMENT.status === "running" ? "glaze" : null);
  assert.equal(requestArm(cookie("old-experiment.glaze")), null);
  assert.equal(requestArm(cookie(`${DESIGN_EXPERIMENT.key}.neon`)), null);
  assert.equal(requestArm(new Headers()), null);
});

test("the head script parses and only assigns after analytics consent", () => {
  assert.doesNotThrow(() => new Function(EXPERIMENT_SCRIPT));
  assert.match(EXPERIMENT_SCRIPT, /ugc\.analytics\.consent/);
  assert.match(EXPERIMENT_SCRIPT, /doNotTrack/);
  assert.match(EXPERIMENT_SCRIPT, /globalPrivacyControl/);
});

test("tags are stored and the report counts sessions per arm", async () => {
  await writeEvents(db, batch("control", [{ name: "page_view" }, { name: "page_engagement", properties: { seconds: 45 } }]), now);
  await writeEvents(db, batch("control", [{ name: "page_view" }]), now);
  const glazeSession = crypto.randomUUID();
  await writeEvents(db, batch("glaze", [{ name: "page_view" }, { name: "scroll_depth", properties: { depth: 75 } }, { name: "job_brief_open", properties: { jobId: "job-1" } }], glazeSession), now);
  await writeServerEvent(db, glazeSession, "profile_saved", "/apply-profile", {}, undefined, "glaze");
  // Untagged traffic and a server-only session never count.
  await writeEvents(db, batch(undefined, [{ name: "page_view" }]), now);
  await writeServerEvent(db, crypto.randomUUID(), "job_submitted", "/post-job", {}, undefined, "control");

  const stored = await db.prepare("SELECT properties FROM analytics_events WHERE session_id = ? AND name = 'page_view'").bind(glazeSession).first<{ properties: string }>();
  assert.deepEqual(JSON.parse(stored!.properties), { exp: DESIGN_EXPERIMENT.key, arm: "glaze" });

  const report = await experimentReport(db, new Date(now.getTime() + 60_000));
  assert.equal(report.arms.control.sessions, 2);
  assert.equal(report.arms.control.engaged, 1);
  assert.equal(report.arms.control.jobs, 0);
  assert.equal(report.arms.glaze.sessions, 1);
  assert.equal(report.arms.glaze.scrolled, 1);
  assert.equal(report.arms.glaze.briefs, 1);
  assert.equal(report.arms.glaze.profiles, 1);
  assert.equal(report.metrics.length, METRICS.length);
  assert.ok(report.metrics.every(metric => metric.verdict === "not-enough-data"));
});

test("comparison is symmetric and only gives a verdict with enough data", () => {
  const engaged = METRICS[0];
  assert.ok(Math.abs(normalCdf(0) - 0.5) < 1e-7);
  assert.ok(Math.abs(normalCdf(1.96) - 0.975) < 1e-4);

  const even = compare(engaged, counts(400, 100), counts(400, 100));
  assert.ok(Math.abs(even.probabilityGlazeBetter! - 0.5) < 1e-9);
  assert.equal(even.verdict, "no-clear-difference");

  const better = compare(engaged, counts(400, 100), counts(400, 160));
  assert.ok(better.probabilityGlazeBetter! > 0.99);
  assert.equal(better.verdict, "glaze-likely-better");
  assert.ok(better.difference!.low > 0 && better.difference!.high > better.difference!.low);

  const worse = compare(engaged, counts(400, 160), counts(400, 100));
  assert.equal(worse.verdict, "control-likely-better");

  const small = compare(engaged, counts(20, 2), counts(20, 12));
  assert.equal(small.verdict, "not-enough-data");
  assert.ok(small.probabilityGlazeBetter! > 0.9);

  assert.equal(compare(engaged, counts(0, 0), counts(10, 3)).probabilityGlazeBetter, null);
});
