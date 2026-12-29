import { before, after, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { Miniflare } from "miniflare";
import { adminReportDays, analyticsPath, batchSchema, referralSource, regionRule, reportDays, requestAsn, SESSION_COOKIE, type EventBatch, type EventProperties } from "./model";
import { writeEvents, writeServerEvent, pruneEvents } from "./store";
import { analyticsReport, reportCsv } from "./report";
import { collectEvents } from "./ingest";
import { SCRAPER_USER_AGENTS } from "./scraper-user-agents.mjs";
import { EMAIL_CAMPAIGNS } from "../email-list/lists";
import type { D1Database } from "@/cloudflare-env";
import { applyJobBoardMigrations } from "../job-board/test-migrations";
const mf = new Miniflare({ modules: true, script: "export default { fetch() { return new Response('test'); } }", compatibilityDate: "2026-07-25", d1Databases: ["JOB_BOARD"] });
const db = await mf.getD1Database("JOB_BOARD") as unknown as D1Database;
const now = new Date("2026-10-25T16:00:00.000Z");
const sessionId = crypto.randomUUID();
function batch(events: { name: EventBatch["events"][number]["name"]; path?: string; properties?: EventBatch["events"][number]["properties"]; at?: number }[], id = sessionId): EventBatch {
  return { consent: true, sessionId: id, source: "chatgpt", device: "mobile", events: events.map(event => ({ id: crypto.randomUUID(), name: event.name, path: event.path || "/", properties: event.properties || {}, occurredAt: new Date(now.getTime() - 60_000 + (event.at || 0) * 1000).toISOString() })) };
}
before(async () => {
  await applyJobBoardMigrations(db);
});
after(async () => { await mf.dispose(); });
beforeEach(async () => { await db.prepare("DELETE FROM analytics_events").run(); });

test("route templates discard queries and private profile identifiers", () => {
  assert.equal(analyticsPath("/jobs?email=private@example.com#token"), "/jobs");
  assert.equal(analyticsPath("/creator-profile/secret-share-id"), "/creator-profile/:id");
  assert.equal(analyticsPath("/jobs/abc/apply?token=secret"), "/jobs/:id/apply");
  for (const path of ["/dashboard/admin", "/api/auth/callback", "/reset-password/secret", "//evil.example", "/unknown"]) assert.equal(analyticsPath(path), null);
  assert.equal(reportDays("900"), 30);
  assert.equal(reportDays("7"), 7);
  // The 24-hour period is for the admin report only.
  assert.equal(reportDays("1"), 30);
  assert.equal(adminReportDays("1"), 1);
  assert.equal(adminReportDays("900"), 30);
});
test("referral matching uses hostname boundaries", () => {
  assert.equal(referralSource("https://chatgpt.com/c/private", "https://ugc.community"), "chatgpt");
  assert.equal(referralSource("https://chatgpt.com.evil.example", "https://ugc.community"), "other");
  assert.equal(referralSource("https://ugc.community/jobs?q=private", "https://ugc.community"), "internal");
  assert.equal(referralSource("", "https://ugc.community"), "direct");
});
test("strict event validation rejects private properties and client-forged outcomes", () => {
  assert.equal(batchSchema.safeParse(batch([{ name: "page_view" }])).success, true);
  const payload = batch([{ name: "form_start", properties: { form: "profile" } }]);
  for (const fields of [{ email: "private@example.com" }, { query: "my email" }, { message: "private" }, { userId: "account" }]) {
    assert.equal(batchSchema.safeParse({ ...payload, events: [{ ...payload.events[0], properties: fields }] }).success, false);
  }
  assert.equal(batchSchema.safeParse({ ...payload, events: [{ ...payload.events[0], name: "application_sent" }] }).success, false);
  assert.equal(batchSchema.safeParse({ ...payload, consent: false }).success, false);
  assert.equal(batchSchema.safeParse({ ...payload, events: Array(21).fill(payload.events[0]) }).success, false);
});
test("retries deduplicate, private paths are normalized, and server outcomes deduplicate", async () => {
  const events = batch([{ name: "page_view", path: "/creator-profile/private-share?email=private" }]);
  await writeEvents(db, events, now); await writeEvents(db, events, now);
  await writeServerEvent(db, sessionId, "application_sent", "/jobs/:id/apply", { jobId: "job-1" }, "application-1");
  await writeServerEvent(db, sessionId, "application_sent", "/jobs/:id/apply", { jobId: "job-1" }, "application-1");
  const rows = await db.prepare("SELECT * FROM analytics_events").all<{ path: string }>();
  assert.equal(rows.results.length, 2);
  assert.equal(rows.results[0].path, "/creator-profile/:id");
  assert.doesNotMatch(JSON.stringify(rows.results), /private-share|private@example/);
});
test("funnels require ordered stages and handle out-of-order beacon arrival", async () => {
  await writeEvents(db, batch([{ name: "apply_click", at: 4 }, { name: "job_brief_open", at: 2 }, { name: "page_view", path: "/jobs", at: 0 }]), now);
  await writeEvents(db, batch([{ name: "apply_click", at: 0 }, { name: "page_view", path: "/", at: 1 }, { name: "job_brief_open", at: 2 }], crypto.randomUUID()), now);
  await writeEvents(db, batch([{ name: "page_view", path: "/about" }], crypto.randomUUID()), now);
  const report = await analyticsReport(db, 7, new Date(now.getTime() + 1));
  assert.deepEqual(report.browserFunnel.map(step => step.sessions), [2, 2, 1]);
  assert.equal(report.current.sessions, 3);
  assert.equal(report.current.applyClicks, 2);
  assert.equal(report.sources[0].label, "chatgpt");
  assert.equal(report.sources[0].sessions, 3);
  assert.equal(report.devices[0].label, "mobile");
});
test("the 24-hour report charts clock hours and compares with the 24 hours before", async () => {
  const at = new Date("2026-10-25T16:20:00.000Z"), hoursAgo = (hours: number) => new Date(at.getTime() - hours * 3600_000);
  await writeEvents(db, batch([{ name: "page_view" }, { name: "page_view", path: "/jobs" }]), hoursAgo(1));
  await writeEvents(db, batch([{ name: "page_view" }], crypto.randomUUID()), hoursAgo(23.9));
  await writeEvents(db, batch([{ name: "page_view" }], crypto.randomUUID()), hoursAgo(30));
  await writeEvents(db, batch([{ name: "page_view" }], crypto.randomUUID()), hoursAgo(49));
  const report = await analyticsReport(db, 1, at);
  assert.equal(report.days, 1);
  assert.equal(report.current.pageviews, 3); assert.equal(report.previous.pageviews, 1);
  // 16:20 to 16:20 touches 25 clock hours; empty ones are kept.
  assert.equal(report.hourly?.length, 25);
  assert.equal(report.hourly?.[0].startsAt, "2026-10-24T16:00:00.000Z");
  assert.deepEqual(report.hourly?.filter(hour => hour.pageviews).map(hour => [hour.startsAt, hour.pageviews, hour.sessions]), [["2026-10-24T16:00:00.000Z", 1, 1], ["2026-10-25T15:00:00.000Z", 2, 1]]);
  assert.match(reportCsv(report), /"hourly pageviews","2026-10-25T15:00:00.000Z","2","1"/);
  assert.equal((await analyticsReport(db, 7, at)).hourly, undefined);
});
test("reports separate browser traffic from server outcomes and compare prior windows", async () => {
  await writeEvents(db, batch([{ name: "page_view" }, { name: "page_engagement", properties: { seconds: 15 } }]), now);
  await writeEvents(db, batch([{ name: "page_view" }], crypto.randomUUID()), new Date(now.getTime() - 9 * 86400_000));
  await writeServerEvent(db, crypto.randomUUID(), "application_sent", "/jobs/:id/apply", { jobId: "job-1" }, "send-1");
  // Make the server outcome deterministic for the report's clock.
  await db.prepare("UPDATE analytics_events SET received_at=? WHERE origin='server'").bind(new Date(now.getTime() - 1).toISOString()).run();
  const report = await analyticsReport(db, 7, new Date(now.getTime() + 1));
  assert.equal(report.current.sessions, 1); assert.equal(report.current.pageviews, 1);
  assert.equal(report.current.sent, 1); assert.equal(report.current.engaged, 1); assert.equal(report.current.seconds, 15);
  assert.equal(report.previous.sessions, 1);
  assert.equal(report.daily.length, 8);
  assert.equal(report.daily.reduce((sum, day) => sum + day.pageviews, 0), 1);
  assert.equal(report.jobs[0].sent, 1);
  assert.equal(report.sources.reduce((sum, row) => sum + row.sessions, 0), 1);
  assert.equal(reportCsv(report).startsWith('"Section","Label","Events","Sessions"'), true);
  const malicious = { ...report, pages: [{ label: '=IMPORTDATA("evil")', events: 1, sessions: 1 }] };
  assert.match(reportCsv(malicious), /'=/);
});
test("retention deletes expired events and keeps the boundary", async () => {
  await writeEvents(db, batch([{ name: "page_view" }]), new Date(now.getTime() - 91 * 86400_000));
  await writeEvents(db, batch([{ name: "page_view" }]), new Date(now.getTime() - 90 * 86400_000));
  await pruneEvents(db, now);
  assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM analytics_events").first<{ n: number }>())?.n, 1);
});
function request(payload: unknown, headers: Record<string, string> = {}) {
  return new Request("https://ugc.community/api/analytics/events", { method: "POST", headers: { origin: "https://ugc.community", "content-type": "application/json", cookie: `${SESSION_COOKIE}=${sessionId}`, "cf-connecting-ip": "192.0.2.1", ...headers }, body: JSON.stringify(payload) });
}
const bindings = async () => ({ JOB_BOARD: db, PUBLIC_API_RATE_LIMITER: { limit: async () => ({ success: true }) } });
test("collector enforces origin, consent cookie, privacy signals, and payload size", async () => {
  const payload = batch([{ name: "page_view" }]);
  assert.equal((await collectEvents(request(payload), bindings)).status, 204);
  assert.equal((await collectEvents(request(payload, { origin: "https://evil.example" }), bindings)).status, 403);
  assert.equal((await collectEvents(request(payload, { origin: "" }), bindings)).status, 403);
  assert.equal((await collectEvents(request(payload, { cookie: "" }), bindings)).status, 403);
  assert.equal((await collectEvents(request(payload, { "sec-fetch-site": "cross-site" }), bindings)).status, 403);
  let calls = 0;
  const noBinding = async () => { calls++; throw new Error("must not read db"); };
  for (const headers of ([{ dnt: "1" }, { "sec-gpc": "1" }, { "user-agent": "Googlebot" }, { "user-agent": SCRAPER_USER_AGENTS[0] }, { "user-agent": SCRAPER_USER_AGENTS[1] }] as Record<string, string>[])) assert.equal((await collectEvents(request(payload, headers), noBinding)).status, 204);
  assert.equal(calls, 0);
  const currentChrome = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36";
  const stored = async () => (await db.prepare("SELECT COUNT(*) AS n FROM analytics_events").first<{ n: number }>())?.n ?? 0;
  const before = await stored();
  assert.equal((await collectEvents(request(batch([{ name: "page_view" }]), { "user-agent": SCRAPER_USER_AGENTS[0] }), bindings)).status, 204);
  assert.equal(await stored(), before, "a known scraper's batch is not stored");
  assert.equal((await collectEvents(request(batch([{ name: "page_view" }]), { "user-agent": currentChrome }), bindings)).status, 204);
  assert.equal(await stored(), before + 1, "a current Chrome is still counted");
  assert.equal((await collectEvents(request({ padding: "x".repeat(25000) }), bindings)).status, 400);
});
test("default-on batches are stored only outside opt-in regions", async () => {
  const count = async () => (await db.prepare("SELECT COUNT(*) AS n FROM analytics_events").first<{ n: number }>())?.n;
  const payload = { ...batch([{ name: "page_view" }]), consent: "default" as const };
  for (const country of ["DE", "GB", "CH", "NO", null, "XX", "T1"]) assert.equal((await collectEvents(request(payload), bindings, true, country)).status, 204);
  assert.equal(await count(), 0, "EEA/UK/CH and unknown countries drop default-on events");
  assert.equal((await collectEvents(request(payload), bindings, true, "US")).status, 204);
  assert.equal(await count(), 1);
  const explicit = { ...batch([{ name: "page_view" }]), consent: "explicit" as const };
  assert.equal((await collectEvents(request(explicit), bindings, true, "DE")).status, 204);
  assert.equal(await count(), 2, "explicit opt-in is stored everywhere");
  assert.equal(regionRule("us"), "opt-out"); assert.equal(regionRule("FR"), "opt-in"); assert.equal(regionRule(""), "opt-in");
});
test("an admin's browser is not counted, including what its session recorded before signing in", async () => {
  const count = async (id: string) => (await db.prepare("SELECT COUNT(*) AS n FROM analytics_events WHERE session_id = ?").bind(id).first<{ n: number }>())?.n;
  const visitor = crypto.randomUUID();
  await writeEvents(db, batch([{ name: "page_view" }], visitor));
  await writeEvents(db, batch([{ name: "page_view" }, { name: "job_brief_open", properties: { jobId: "job-1" } }]));
  assert.equal(await count(sessionId), 2, "signed out: counted");
  const admin = async () => true;
  assert.equal((await collectEvents(request(batch([{ name: "page_view" }])), bindings, true, "US", null, admin)).status, 204);
  assert.equal(await count(sessionId), 0, "signed in as admin: nothing stored, earlier pages deleted");
  assert.equal(await count(visitor), 1, "other sessions are untouched");
  assert.equal((await collectEvents(request(batch([{ name: "page_view" }])), bindings, true, "US", null, async () => false)).status, 204);
  assert.equal(await count(sessionId), 1);
});
test("collector drops events from cloud and hosting networks without reading the database", async () => {
  const payload = batch([{ name: "page_view" }]);
  let calls = 0;
  const counted = async () => { calls++; return bindings(); };
  for (const asn of [132203, 16509, 8075, 24940]) assert.equal((await collectEvents(request(payload), counted, true, "SG", asn)).status, 204);
  assert.equal(calls, 0, "hosting networks never reach the store");
  // Home ISPs, mobile carriers and privacy relays (Cloudflare WARP) are kept.
  for (const asn of [7922, 21928, 13335, null]) assert.equal((await collectEvents(request(payload), counted, true, "US", asn)).status, 204);
  assert.equal(calls, 4);
  assert.equal(requestAsn({ asn: 132203 }), 132203);
  assert.equal(requestAsn({ asn: "16509" }), 16509);
  assert.equal(requestAsn({}), null);
  assert.equal(requestAsn(undefined), null);
});
test("collector ignores a brand's browser polling its dashboard pages, but keeps what it does there", async () => {
  const names = async () => (await db.prepare("SELECT name, path FROM analytics_events ORDER BY sequence").all<{ name: string; path: string }>()).results.map(row => `${row.name} ${row.path}`);
  const passive = (path: string): Parameters<typeof batch>[0] => [
    { name: "page_view", path }, { name: "scroll_depth", path, properties: { depth: 50 } }, { name: "page_engagement", path, properties: { seconds: 15 } },
    { name: "web_vital", path, properties: { metric: "LCP", value: 900, sample: "poll-1" } },
  ];
  const expected: string[] = [];
  for (const [path, stored] of [["/dashboard", "/dashboard"], ["/dashboard/postings", "/dashboard/postings"], ["/dashboard/postings/job-1/applicants", "/dashboard/postings/:id/applicants"]]) {
    assert.equal((await collectEvents(request(batch(passive(path))), bindings)).status, 204);
    assert.deepEqual(await names(), expected, `a passive visit to ${path} is not stored`);
    assert.equal((await collectEvents(request(batch([...passive(path), { name: "navigation_click", path, properties: { destination: "post-job" } }, { name: "page_view", path: "/post-job" }])), bindings)).status, 204);
    expected.push(`navigation_click ${stored}`, "page_view /post-job");
    assert.deepEqual(await names(), expected, "clicks and other pages are kept");
    assert.equal((await collectEvents(request(batch([{ name: "page_view", path, properties: { email: EMAIL_CAMPAIGNS[0] } }])), bindings)).status, 204);
    expected.push(`page_view ${stored}`);
    assert.deepEqual(await names(), expected, "an arrival from one of our emails is counted");
  }
});
test("collector rate limits and fails closed without production protections", async () => {
  const payload = batch([{ name: "page_view" }]);
  const limited = await collectEvents(request(payload), async () => ({ JOB_BOARD: db, PUBLIC_API_RATE_LIMITER: { limit: async () => ({ success: false }) } }));
  assert.equal(limited.status, 429); assert.equal(limited.headers.get("retry-after"), "60");
  assert.equal((await collectEvents(request(payload), async () => ({ JOB_BOARD: db }))).status, 503);
  assert.equal((await collectEvents(request(payload), async () => { throw new Error("secret"); })).status, 503);
  assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM analytics_events").first<{ n: number }>())?.n, 0);
});
test("impression ingestion requires a public job identifier and rejects private properties", async () => {
  const valid = batch([{ name: "job_impression", properties: { jobId: "job-public-id" } }]);
  assert.equal(batchSchema.safeParse(valid).success, true);
  assert.equal(batchSchema.safeParse(batch([{ name: "job_impression" }])).success, false);
  assert.equal((await collectEvents(request(valid), bindings)).status, 204);
  const invalid = { ...valid, events: [{ ...valid.events[0], properties: { jobId: "job-public-id", email: "private@example.com" } }] };
  assert.equal((await collectEvents(request(invalid), bindings)).status, 400);
});

test("performance events require bounded measurements and no identifying payload", () => {
  const valid = batch([{ name: "web_vital", properties: { metric: "LCP", value: 1250.5, sample: "v6-123-456" } }]);
  assert.equal(batchSchema.safeParse(valid).success, true);
  for (const properties of [{ metric: "LCP" }, { metric: "CLS", value: 101, sample: "a" }, { metric: "INP", value: -1, sample: "a" }, { metric: "LCP", value: 10, sample: "a", url: "private" }]) {
    assert.equal(batchSchema.safeParse({ ...valid, events: [{ ...valid.events[0], properties }] }).success, false);
  }
});
test("performance p75 uses the latest value per metric sample and selected time window", async () => {
  await writeEvents(db, batch([
    { name: "web_vital", properties: { metric: "LCP", value: 9000, sample: "one" }, at: 1 },
    { name: "web_vital", properties: { metric: "LCP", value: 1000, sample: "one" }, at: 2 },
    { name: "web_vital", properties: { metric: "LCP", value: 2000, sample: "two" }, at: 3 },
    { name: "web_vital", properties: { metric: "LCP", value: 3000, sample: "three" }, at: 4 },
    { name: "web_vital", properties: { metric: "LCP", value: 4000, sample: "four" }, at: 5 },
    { name: "web_vital", properties: { metric: "CLS", value: 0.02, sample: "layout" }, at: 6 },
  ]), now);
  const report = await analyticsReport(db, 7, new Date(now.getTime()+1000));
  assert.deepEqual(report.performance, [{ metric: "CLS", samples: 1, p75: 0.02 }, { metric: "LCP", samples: 4, p75: 3000 }]);
  assert.match(reportCsv(report), /performance p75/);
});
test("engaged sessions need reading time or an action, not just a departure ping", async () => {
  // A crawler or audit: one page view and a 3-second departure ping.
  await writeEvents(db, batch([{ name: "page_view" }, { name: "page_engagement", properties: { seconds: 3 } }]), now);
  // A reader: two short pings that add up to 12 seconds.
  await writeEvents(db, batch([{ name: "page_view" }, { name: "page_engagement", properties: { seconds: 6 } }, { name: "page_engagement", properties: { seconds: 6 } }], crypto.randomUUID()), now);
  // Someone who opened a brief right away.
  await writeEvents(db, batch([{ name: "page_view" }, { name: "job_brief_open", properties: { jobId: "job-1" } }], crypto.randomUUID()), now);
  const report = await analyticsReport(db, 7, new Date(now.getTime() + 1));
  assert.equal(report.current.sessions, 3);
  assert.equal(report.current.engaged, 2);
  assert.deepEqual(report.sources.map(row => [row.label, row.sessions, row.engaged]), [["chatgpt", 3, 2]]);
  assert.match(reportCsv(report), /"sources","chatgpt","3","3","2"/);
});
test("rail events need a rail, and a jobId exactly when the card is a paid listing", () => {
  const ok = (properties: EventProperties) => batchSchema.safeParse(batch([{ name: "rail_impression", properties }])).success;
  assert.equal(ok({ rail: "side", featured: true, jobId: "job-1" }), true);
  assert.equal(ok({ rail: "strip", featured: false }), true);
  assert.equal(ok({ featured: true, jobId: "job-1" }), false);
  assert.equal(ok({ rail: "side", featured: true }), false);
  assert.equal(ok({ rail: "side", featured: false, jobId: "job-1" }), false);
  assert.equal(ok({ rail: "side" }), false);
  assert.equal(batchSchema.safeParse(batch([{ name: "rail_click", properties: { rail: "middle" } as unknown as EventProperties }])).success, false);
});
test("feature offer events need a job ID and whether the offer is a renewal", () => {
  const ok = (name: "feature_offer_view" | "feature_offer_click", properties: EventProperties) => batchSchema.safeParse(batch([{ name, path: "/dashboard/postings", properties }])).success;
  assert.equal(ok("feature_offer_view", { jobId: "job-1", renew: false }), true);
  assert.equal(ok("feature_offer_view", { jobId: "job-1", renew: true }), true);
  assert.equal(ok("feature_offer_click", { jobId: "job-1", renew: false, boost: true }), true);
  assert.equal(ok("feature_offer_click", { jobId: "job-1", renew: true }), true);
  assert.equal(ok("feature_offer_view", { jobId: "job-1" }), false);
  assert.equal(ok("feature_offer_click", { renew: false, boost: true }), false);
  assert.equal(batchSchema.safeParse(batch([{ name: "feature_offer_view", path: "/post-job", properties: { jobId: "job-1", renew: false } }])).success, true);
});
