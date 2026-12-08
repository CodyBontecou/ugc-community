import { before, after, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { Miniflare } from "miniflare";
import type { D1Database } from "@/cloudflare-env";
import { featuredReport, perListingDay } from "./featured-report";
import { writeEvents } from "./store";
import type { EventBatch, EventProperties } from "./model";
import { applyJobBoardMigrations } from "../job-board/test-migrations";
const mf = new Miniflare({ modules: true, script: "export default { fetch() { return new Response('test'); } }", compatibilityDate: "2026-07-25", d1Databases: ["JOB_BOARD"] });
const db = await mf.getD1Database("JOB_BOARD") as unknown as D1Database;
// Noon local (UTC-4) on Dec 10.
const now = new Date("2026-12-10T16:00:00Z");
const daysAgo = (n: number) => new Date(now.getTime() - n * 86400_000).toISOString();
before(async () => { await applyJobBoardMigrations(db); });
after(async () => { await mf.dispose(); });
async function job(id: string, fields: Record<string, string | number | null> = {}) {
  const row = { status: "published", published_at: daysAgo(6), closing_at: null, featured_paid_at: null, featured_until: null, featured_amount_cents: null, featured_refunded_at: null, ...fields };
  await db.prepare(`INSERT INTO board_jobs(id,status,company,title,description,created_at,updated_at,published_at,closing_at,featured_paid_at,featured_until,featured_amount_cents,featured_refunded_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(id, row.status, `Co ${id}`, `Listing ${id}`, "d", daysAgo(10), daysAgo(1), row.published_at, row.closing_at, row.featured_paid_at, row.featured_until, row.featured_amount_cents, row.featured_refunded_at).run();
}
async function events(names: EventBatch["events"][number]["name"][], properties: EventProperties, at: string, source: EventBatch["source"] = "direct") {
  await writeEvents(db, { consent: true, sessionId: crypto.randomUUID(), source, device: "desktop", events: names.map(name => ({ id: crypto.randomUUID(), occurredAt: at, name, path: "/jobs", properties })) }, new Date(at));
}
beforeEach(async () => {
  for (const table of ["analytics_events", "board_jobs", "board_apply_clicks"]) await db.prepare(`DELETE FROM ${table}`).run();
});

test("splits each listing's live days into featured and unfeatured, and compares per listing-day", async () => {
  // Featured from 3 days ago (14-day window), published 6 days ago: 3 unfeatured days, then 4 featured days (incl. today).
  await job("paid", { featured_paid_at: daysAgo(4), featured_until: new Date(Date.parse(daysAgo(3)) + 14 * 86400_000).toISOString(), featured_amount_cents: 9900 });
  await job("plain");
  await events(["job_impression", "job_brief_open"], { jobId: "paid" }, daysAgo(1));
  await events(["job_impression"], { jobId: "paid" }, daysAgo(1));
  await events(["job_impression"], { jobId: "plain" }, daysAgo(1));
  await db.prepare("INSERT INTO board_apply_clicks(job_id,day,clicks) VALUES('paid',?,2)").bind(daysAgo(1).slice(0, 10)).run();
  const report = await featuredReport(db, { days: 7 }, now);
  assert.equal(report.featured.listingDays, 4);
  assert.equal(report.unfeatured.listingDays, 3 + 7);
  assert.equal(report.featured.impressions, 2); assert.equal(report.featured.briefs, 1); assert.equal(report.featured.sentToSite, 2);
  assert.equal(report.unfeatured.impressions, 1);
  assert.equal(perListingDay(report.featured, "impressions"), 0.5);
  assert.equal(report.revenue.purchases, 1); assert.equal(report.revenue.netCents, 9900); assert.equal(report.revenue.activeNow, 1);
  const paid = report.purchases[0];
  assert.equal(paid.id, "paid"); assert.equal(paid.featured.listingDays, 4); assert.equal(paid.unfeatured.listingDays, 3);
  const yesterday = report.daily.find(d => d.day === daysAgo(1).slice(0, 10))!;
  assert.deepEqual(yesterday, { day: yesterday.day, featuredLive: 1, unfeaturedLive: 1, featuredImpressions: 2, unfeaturedImpressions: 1 });
});

test("refunds count against revenue, and paid listings still in review are listed without live days", async () => {
  await job("refunded", { featured_paid_at: daysAgo(2), featured_amount_cents: 4900, featured_refunded_at: daysAgo(1) });
  await job("waiting", { status: "pending_review", published_at: null, featured_paid_at: daysAgo(1), featured_amount_cents: 9900 });
  await job("closed", { status: "closed", closing_at: daysAgo(3) });
  const report = await featuredReport(db, { days: 7 }, now);
  assert.deepEqual(report.revenue, { purchases: 2, grossCents: 14800, refundedCents: 4900, netCents: 9900, activeNow: 0 });
  assert.deepEqual(report.purchases.map(p => p.id), ["waiting", "refunded"]);
  assert.equal(report.purchases[0].featured.listingDays, 0);
  // A refunded feature never counts as featured days.
  assert.equal(report.featured.listingDays, 0);
  // Closed 3 days ago: live from 6 days ago through its closing day.
  assert.equal(report.unfeatured.listingDays, 7 + 4);
});

test("placement separates feed rank and clicks from Monday email clicks", async () => {
  await job("paid"); await job("plain");
  await events(["job_impression", "job_brief_open"], { jobId: "paid", featured: true, position: 1 }, daysAgo(1));
  await events(["job_impression"], { jobId: "plain", featured: false, position: 7 }, daysAgo(1));
  await events(["job_impression"], { jobId: "plain", featured: false, position: 3 }, daysAgo(1));
  await events(["job_brief_open"], { jobId: "paid", featured: true }, daysAgo(1), "email");
  await events(["job_impression"], { jobId: "plain" }, daysAgo(1));
  const report = await featuredReport(db, { days: 7 }, now);
  assert.deepEqual(report.placement, [
    { via: "feed", featured: true, impressions: 1, briefs: 1, averagePosition: 1 },
    { via: "feed", featured: false, impressions: 2, briefs: 0, averagePosition: 5 },
    { via: "email", featured: true, impressions: 0, briefs: 1, averagePosition: null },
  ]);
});

test("revenue counts extra rail spots and add-ons, and a Boost once at its full price", async () => {
  await db.batch(["board_job_upgrades", "board_featured_spots"].map(table => db.prepare(`DELETE FROM ${table}`)));
  await db.prepare("DELETE FROM board_jobs").run();
  await job("boosted", { featured_paid_at: daysAgo(2), featured_until: new Date(Date.parse(daysAgo(2)) + 14 * 86400_000).toISOString(), featured_amount_cents: 9900 });
  await job("addon");
  const upgrade = (id: string, jobId: string, kind: string, cents: number, intent: string | null, checkout: string, refunded: string | null = null) =>
    db.prepare("INSERT INTO board_job_upgrades (id, job_id, kind, amount_cents, checkout_id, payment_intent, paid_at, refunded_at) VALUES (?,?,?,?,?,?,?,?)")
      .bind(id, jobId, kind, cents, checkout, intent, daysAgo(2), refunded).run();
  await upgrade("u1", "boosted", "highlight", 2000, null, "cs_b:highlight");
  await upgrade("u2", "boosted", "bump", 3000, null, "cs_b:bump");
  await upgrade("u3", "addon", "highlight", 2900, "pi_a", "cs_a", daysAgo(1));
  await db.prepare("INSERT INTO board_featured_spots (checkout_id, job_id, spots, amount_cents, payment_intent, paid_at, until) VALUES ('cs_s','boosted',1,12400,'pi_s',?,?)")
    .bind(daysAgo(1), new Date(Date.now() + 13 * 86400_000).toISOString()).run();
  const report = await featuredReport(db, { days: 7 }, now);
  assert.deepEqual(report.revenue, { purchases: 3, grossCents: 9900 + 5000 + 2900 + 12400, refundedCents: 2900, netCents: 9900 + 5000 + 12400, activeNow: 1 });
  const boosted = report.purchases.find(p => p.id === "boosted")!;
  assert.equal(boosted.amountCents, 14900);
  assert.equal(boosted.boost, true);
});


test("rail rows count each card's impressions, sessions and clicks per rail, with the Advertise card apart", async () => {
  await job("paid");
  await events(["rail_impression", "rail_click"], { rail: "side", featured: true, jobId: "paid" }, daysAgo(1));
  await events(["rail_impression"], { rail: "side", featured: true, jobId: "paid" }, daysAgo(1));
  await events(["rail_impression"], { rail: "strip", featured: true, jobId: "paid" }, daysAgo(2));
  await events(["rail_impression", "rail_click"], { rail: "side", featured: false }, daysAgo(1));
  const report = await featuredReport(db, { days: 7 }, now);
  assert.deepEqual(report.rail, [
    { rail: "side", jobId: "paid", company: "Co paid", impressions: 2, sessions: 2, clicks: 1 },
    { rail: "side", jobId: null, company: null, impressions: 1, sessions: 1, clicks: 1 },
    { rail: "strip", jobId: "paid", company: "Co paid", impressions: 1, sessions: 1, clicks: 0 },
  ]);
  // Rail events stay out of the feed numbers.
  assert.equal(report.placement.length, 0);
  assert.equal(report.featured.impressions + report.unfeatured.impressions, 0);
});
