import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { Miniflare } from "miniflare";
import type { D1Database } from "@/cloudflare-env";
import type { BoardJob } from "./model";
import { FEATURED_BASE_CENTS, FEATURED_SPOTS, FEATURED_STEP_CENTS } from "./featured-terms";
import { listingOffer } from "./listing-offer";
import { featuredComparison, offerReason, renewedUntil } from "./listing-offer-terms";
import { reviewJob, submitDirectJob } from "./store";
import { applyJobBoardMigrations } from "./test-migrations";

const mf = new Miniflare({ modules: true, script: "export default { fetch() { return new Response('test'); } }", compatibilityDate: "2026-07-25", d1Databases: ["JOB_BOARD"] });
const db = (await mf.getBindings<{ JOB_BOARD: D1Database }>()).JOB_BOARD;
const DAY = 86400_000, start = Date.parse("2026-12-01T12:00:00.000Z");
const now = "2026-12-29T16:00:00.000Z", at = (days: number) => new Date(Date.parse(now) + days * DAY).toISOString();
before(async () => { await applyJobBoardMigrations(db); });
after(async () => { await mf.dispose(); });
beforeEach(async () => { await db.prepare("UPDATE board_jobs SET status='closed', featured_until=NULL").run(); });

const days = (values: number[]) => values.map((impressions, index) => ({ day: new Date(start + index * DAY).toISOString().slice(0, 10), impressions }));

test("a drop is quoted from the best day and yesterday, never from today", () => {
  assert.deepEqual(offerReason(days([0, 34, 41, 38, 20, 16, 15, 14, 2])), { kind: "down", yesterday: 14, best: 41, bestDay: "2026-12-03" });
  // One slow day isn't a drop, nor is a listing still at its best.
  assert.deepEqual(offerReason(days([0, 34, 41, 38, 39, 40, 12, 5])), { kind: "views", views: 209 });
  assert.deepEqual(offerReason(days([0, 12, 20, 41, 3])), { kind: "views", views: 76 });
  // A quiet listing gets no numbers.
  assert.equal(offerReason(days([0, 5, 1, 0, 1, 1, 0])), null);
  assert.equal(offerReason([]), null);
});

test("featured days are compared only over full days of a first run, and only when they were better", () => {
  const daily = days([0, 9, 30, 28, 32, 50, 48, 44, 40, 42, 3]);
  const job = { publishedAt: "2026-12-02T15:00:00.000Z", featuredPaidAt: "2026-12-06T15:00:00.000Z", featuredUntil: "2026-12-20T15:00:00.000Z" };
  // Before: Dec 3 to 5. Featured: Dec 7 to 10. The go-live day, the payment day and today are left out.
  assert.deepEqual(featuredComparison(daily, job), { featured: 44, before: 30 });
  assert.equal(featuredComparison(days([0, 9, 60, 62, 64, 50, 48, 44, 40, 42, 3]), job), null, "no better than before");
  assert.equal(featuredComparison(daily, { ...job, featuredUntil: "2027-01-03T15:00:00.000Z" }), null, "renewed");
  assert.equal(featuredComparison(daily, { ...job, featuredPaidAt: "2026-12-01T15:00:00.000Z", featuredUntil: "2026-12-16T15:00:00.000Z" }), null, "featured from the first day");
});

test("a renewal runs on from a running feature, or from now", () => {
  assert.equal(renewedUntil({ running: true, featuredUntil: "2027-01-01T00:00:00.000Z" }, now), "2027-01-15T00:00:00.000Z");
  assert.equal(renewedUntil({ running: false, featuredUntil: "2026-12-20T00:00:00.000Z" }, now), at(14));
});

let counter = 0;
async function listing({ link = false } = {}) {
  counter++;
  const user = `offer-brand-${counter}`, email = `brand${counter}@example.com`;
  const id = await submitDirectJob(db, {
    contactEmail: email, company: `Brand ${counter}`, title: `Role ${counter}`, description: "Make a product video",
    compensationType: "cash", compensationText: "USD $100 per video", cashAmount: 100, deliverables: "One video", eligibility: "US",
    usageRights: "Organic 30 days", applicationUrl: link ? "https://example.com/apply" : "", applicationEmail: link ? "" : email, closingAt: at(30),
  }, { id: user, email });
  const pending = await listingOffer(db, id, user, now);
  const job = await db.prepare("SELECT * FROM board_jobs WHERE id=?").bind(id).first<BoardJob>();
  assert.ok(job);
  await reviewJob(db, { id, expectedUpdatedAt: job.updated_at, action: "publish", company: job.company, title: job.title, description: job.description,
    compensationType: job.compensation_type, compensationText: job.compensation_text, cashAmount: job.cash_amount, deliverables: job.deliverables,
    eligibility: job.eligibility, usageRights: job.usage_rights, applicationUrl: job.application_url, applicationEmail: job.application_email ?? "", closingAt: job.closing_at,
    campaignKey: `campaign-${id}`, notes: "", verified: true });
  return { id, user, email, pending };
}
const feature = (id: string, until: string, cents = FEATURED_BASE_CENTS) => db.prepare("UPDATE board_jobs SET featured_paid_at=?, featured_until=?, featured_amount_cents=?, featured_spots=1 WHERE id=?").bind(at(-14), until, cents, id).run();

test("a live listing is offered to its poster only, with the feed as it would look", async () => {
  const other = await listing(), mine = await listing({ link: true });
  assert.equal(mine.pending, null, "nothing on the report while it's in review");
  const offer = await listingOffer(db, mine.id, mine.user, now);
  assert.equal(offer?.kind, "feature");
  assert.equal(offer?.cents, FEATURED_BASE_CENTS);
  assert.equal(offer?.full, false);
  assert.equal(offer?.inboxEmail, mine.email, "applies on its own site: offered the inbox");
  assert.deepEqual(offer?.rows.map(row => row.id), [mine.id, other.id]);
  assert.equal(await listingOffer(db, mine.id, other.user, now), null);
  assert.equal((await listingOffer(db, other.id, other.user, now))?.inboxEmail, null);
  await db.prepare("UPDATE board_jobs SET closing_at=? WHERE id=?").bind(at(-1), mine.id).run();
  assert.equal(await listingOffer(db, mine.id, mine.user, now), null, "closed");
});

test("a featured listing is offered its own price again; a full feed says so", async () => {
  const mine = await listing(), next = await listing();
  await feature(mine.id, at(3), 12_400);
  const offer = await listingOffer(db, mine.id, mine.user, now);
  assert.equal(offer?.kind, "renew");
  assert.deepEqual([offer?.cents, offer?.keepsPrice, offer?.running, offer?.full], [12_400, true, true, false]);
  assert.equal((await listingOffer(db, next.id, next.user, now))?.cents, FEATURED_BASE_CENTS + FEATURED_STEP_CENTS);
  await db.prepare("UPDATE board_jobs SET featured_spots=? WHERE id=?").bind(FEATURED_SPOTS, mine.id).run();
  assert.equal((await listingOffer(db, next.id, next.user, now))?.full, true);
  await db.prepare("UPDATE board_jobs SET featured_refunded_at=? WHERE id=?").bind(now, mine.id).run();
  assert.equal(await listingOffer(db, mine.id, mine.user, now), null, "refunded");
});
