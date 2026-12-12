import { before, after, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { Miniflare } from "miniflare";
import type { D1Database } from "@/cloudflare-env";
import { applyJobBoardMigrations } from "../job-board/test-migrations";
import { batchSchema, type EventBatch } from "../analytics/model";
import { writeEvents, writeServerEvent } from "../analytics/store";
import { EXPERIMENT, EXPERIMENT_COOKIE, EXPERIMENT_SCRIPT, REGION_COOKIE, requestArm, withRegionCookie } from "./experiment";
import { compare, decide, experimentReport, METRICS, normalCdf, type ArmCounts } from "./report";
import { reportTokenOk } from "./access";

const mf = new Miniflare({ modules: true, script: "export default { fetch() { return new Response('test'); } }", compatibilityDate: "2026-07-25", d1Databases: ["JOB_BOARD"] });
const db = await mf.getD1Database("JOB_BOARD") as unknown as D1Database;
const now = new Date(Date.parse(EXPERIMENT.startedAt) + 86400_000);

type Event = { name: EventBatch["events"][number]["name"]; path?: string; properties?: EventBatch["events"][number]["properties"] };
function batch(arm: EventBatch["arm"], events: Event[], sessionId = crypto.randomUUID()): EventBatch {
  return { consent: "default", sessionId, source: "direct", device: "desktop", arm, events: events.map(event => ({ id: crypto.randomUUID(), name: event.name, path: event.path || "/", properties: event.properties || {}, occurredAt: now.toISOString() })) };
}
const counts = (sessions: number, value: number): ArmCounts => ({ sessions, pageviews: 0, seconds: 0, openedJob: value, engaged: value, scrolled: 0, searched: 0, briefs: 0, applyClicks: 0, formStarts: 0, profiles: 0, applications: 0, jobs: 0 });

before(async () => { await applyJobBoardMigrations(db); });
after(async () => { await mf.dispose(); });
beforeEach(async () => { await db.prepare("DELETE FROM analytics_events").run(); });

test("batches accept only known arms", () => {
  assert.equal(batchSchema.safeParse(batch("variant", [{ name: "page_view" }])).success, true);
  assert.equal(batchSchema.safeParse(batch(undefined, [{ name: "page_view" }])).success, true);
  assert.equal(batchSchema.safeParse({ ...batch("variant", [{ name: "page_view" }]), arm: "glaze" }).success, false, "the ended experiment's arm is refused");
});

test("server outcomes read the arm only from a cookie for the current experiment", () => {
  const cookie = (value: string) => new Headers({ cookie: `other=1; ${EXPERIMENT_COOKIE}=${value}` });
  assert.equal(requestArm(cookie(`${EXPERIMENT.key}.variant`)), EXPERIMENT.status === "running" ? "variant" : null);
  assert.equal(requestArm(cookie("design-glaze-2026-12.glaze")), null);
  assert.equal(requestArm(cookie(`${EXPERIMENT.key}.neon`)), null);
  assert.equal(requestArm(new Headers()), null);
});

test("the head script parses and only assigns visitors analytics may measure", () => {
  assert.doesNotThrow(() => new Function(EXPERIMENT_SCRIPT));
  assert.match(EXPERIMENT_SCRIPT, /ugc\.analytics\.consent/);
  assert.match(EXPERIMENT_SCRIPT, /ugc\.analytics\.region/);
  assert.match(EXPERIMENT_SCRIPT, new RegExp(REGION_COOKIE));
  assert.match(EXPERIMENT_SCRIPT, /doNotTrack/);
  assert.match(EXPERIMENT_SCRIPT, /globalPrivacyControl/);
});

test("the region cookie is set only where analytics is on by default", () => {
  const page = () => new Response("<!doctype html>", { headers: { "Content-Type": "text/html; charset=utf-8" } });
  const request = (country: string | null, headers: Record<string, string> = {}) =>
    new Request("https://ugc.community/", { headers: { ...(country ? { "cf-ipcountry": country } : {}), ...headers } });
  const cookie = (response: Response) => response.headers.get("Set-Cookie");
  if (EXPERIMENT.status !== "running") return assert.equal(cookie(withRegionCookie(request("US"), page())), null, "no experiment, no cookie");
  assert.match(cookie(withRegionCookie(request("US"), page())) || "", new RegExp(`^${REGION_COOKIE}=opt-out; Path=/; Max-Age=86400; SameSite=Lax; Secure$`));
  assert.equal(cookie(withRegionCookie(request("FR"), page())), null, "never in opt-in regions");
  assert.equal(cookie(withRegionCookie(request(null), page())), null, "unknown country counts as opt-in");
  assert.equal(cookie(withRegionCookie(request("US", { "Sec-GPC": "1" }), page())), null);
  assert.equal(cookie(withRegionCookie(request("US", { DNT: "1" }), page())), null);
  assert.equal(cookie(withRegionCookie(request("US", { cookie: `${REGION_COOKIE}=opt-out` }), page())), null, "not set again");
  assert.equal(cookie(withRegionCookie(request("US"), new Response("{}", { headers: { "Content-Type": "application/json" } }))), null);
});

test("tags are stored and the report counts homepage sessions per arm", async () => {
  await writeEvents(db, batch("control", [{ name: "page_view" }, { name: "page_engagement", properties: { seconds: 45 } }]), now);
  await writeEvents(db, batch("control", [{ name: "page_view" }]), now);
  const variantSession = crypto.randomUUID();
  await writeEvents(db, batch("variant", [{ name: "page_view" }, { name: "scroll_depth", properties: { depth: 75 } }, { name: "page_view", path: "/jobs/abc" }], variantSession), now);
  await writeServerEvent(db, variantSession, "profile_saved", "/apply-profile", {}, undefined, "variant");
  // Untagged traffic, a server-only session and a session that never saw the homepage don't count.
  await writeEvents(db, batch(undefined, [{ name: "page_view" }]), now);
  await writeServerEvent(db, crypto.randomUUID(), "job_submitted", "/post-job", {}, undefined, "control");
  await writeEvents(db, batch("variant", [{ name: "page_view", path: "/jobs/def" }, { name: "apply_click", path: "/jobs/def", properties: { jobId: "def" } }]), now);

  const stored = await db.prepare("SELECT properties FROM analytics_events WHERE session_id = ? AND name = 'page_view' AND path = '/'").bind(variantSession).first<{ properties: string }>();
  assert.deepEqual(JSON.parse(stored!.properties), { exp: EXPERIMENT.key, arm: "variant" });
  // Server events are stamped with the real clock (writeServerEvent), so the window must reach today, not just `now`.
  const report = await experimentReport(db, new Date(Math.max(now.getTime(), Date.now()) + 60_000));
  assert.equal(report.arms.control.sessions, 2);
  assert.equal(report.arms.control.engaged, 1);
  assert.equal(report.arms.control.openedJob, 0);
  assert.equal(report.arms.control.jobs, 0);
  assert.equal(report.arms.variant.sessions, 1, "the session that never saw / is left out");
  assert.equal(report.arms.variant.openedJob, 1, "a job page view counts as opening a job");
  assert.equal(report.arms.variant.applyClicks, 0);
  assert.equal(report.arms.variant.scrolled, 1);
  assert.equal(report.arms.variant.profiles, 1);
  assert.equal(report.metrics.length, METRICS.length);
  assert.deepEqual(report.metrics.filter(metric => metric.primary).map(metric => metric.key), ["openedJob"]);
  assert.ok(report.metrics.every(metric => metric.verdict === "not-enough-data"));
});

test("comparison is symmetric and only gives a verdict with enough data", () => {
  const opened = METRICS[0];
  assert.ok(Math.abs(normalCdf(0) - 0.5) < 1e-7);
  assert.ok(Math.abs(normalCdf(1.96) - 0.975) < 1e-4);
  const even = compare(opened, counts(400, 100), counts(400, 100));
  assert.ok(Math.abs(even.probabilityVariantBetter! - 0.5) < 1e-9);
  assert.equal(even.verdict, "no-clear-difference");
  const better = compare(opened, counts(400, 100), counts(400, 160));
  assert.ok(better.probabilityVariantBetter! > 0.99);
  assert.equal(better.verdict, "variant-likely-better");
  assert.ok(better.difference!.low > 0 && better.difference!.high > better.difference!.low);
  const worse = compare(opened, counts(400, 160), counts(400, 100));
  assert.equal(worse.verdict, "control-likely-better");
  const small = compare(opened, counts(20, 2), counts(20, 12));
  assert.equal(small.verdict, "not-enough-data");
  assert.ok(small.probabilityVariantBetter! > 0.9);
  assert.equal(compare(opened, counts(0, 0), counts(10, 3)).probabilityVariantBetter, null);
});

test("the decision rule: harm stops at any time, the planned end ships the variant", () => {
  const at = (verdict: string) => ({ status: "running", plannedEnd: "2026-12-24T00:00:00Z", metrics: [{ primary: true, label: "Opened a job", verdict }, { primary: false, label: "Clicked apply", verdict: "control-likely-better" }] }) as Parameters<typeof decide>[0];
  const before = new Date("2026-12-16T00:00:00Z"), after = new Date("2026-12-24T00:00:00Z");
  assert.equal(decide(at("control-likely-better"), before).action, "stop-keep-control");
  assert.equal(decide(at("control-likely-better"), after).action, "stop-keep-control");
  assert.equal(decide(at("not-enough-data"), before).action, "continue", "a secondary metric never decides");
  for (const verdict of ["not-enough-data", "no-clear-difference", "variant-likely-better"]) assert.equal(decide(at(verdict), after).action, "ship-variant");
  assert.equal(decide({ ...at("variant-likely-better"), status: "ended" }, after).action, "none");
});

test("the report endpoint needs the configured bearer token", () => {
  const token = "t".repeat(40);
  const auth = (value?: string) => new Headers(value ? { authorization: value } : {});
  assert.equal(reportTokenOk(auth(`Bearer ${token}`), token), true);
  assert.equal(reportTokenOk(auth(`bearer ${token}`), token), true);
  assert.equal(reportTokenOk(auth(`Bearer ${token}x`), token), false);
  assert.equal(reportTokenOk(auth(`Bearer ${"u".repeat(40)}`), token), false);
  assert.equal(reportTokenOk(auth(), token), false);
  assert.equal(reportTokenOk(auth("Bearer "), ""), false, "no token configured: closed");
  assert.equal(reportTokenOk(auth("Bearer short"), "short"), false, "a short token is refused");
});
