import { test } from "node:test";
import assert from "node:assert/strict";
import type { FeaturedPurchase, GroupStats } from "@/lib/analytics/featured-report";
import { liftFrom, liftSentence, listingLift } from "./featured-lift";
import { resultsEmail } from "./results-email";

const stats = (listingDays: number, listings: number, briefs: number, clicks: number): GroupStats =>
  ({ listingDays, listings, briefs, clicks, impressions: 0, sentToSite: 0, sent: 0 });
const baseline = stats(100, 10, 100, 20); // 1 view and 0.2 apply clicks per listing-day
const purchase = (id: string, featured: GroupStats) => ({ id, featured } as FeaturedPurchase);

test("the site-wide claim needs 3 featured listings, 14 featured days and a 30-day baseline", () => {
  assert.equal(liftFrom({ featured: stats(20, 2, 60, 20), unfeatured: baseline }), null, "two listings");
  assert.equal(liftFrom({ featured: stats(13, 3, 60, 20), unfeatured: baseline }), null, "13 featured days");
  assert.equal(liftFrom({ featured: stats(20, 3, 60, 20), unfeatured: stats(29, 5, 29, 6) }), null, "thin baseline");
  assert.deepEqual(liftFrom({ featured: stats(20, 3, 60, 20), unfeatured: baseline }), { metric: "apply clicks", times: 5 });
});

test("apply clicks come first; views are used when clicks don't clear 1.5x; nothing below that", () => {
  assert.deepEqual(liftFrom({ featured: stats(20, 3, 60, 4), unfeatured: baseline }), { metric: "views", times: 3 });
  assert.equal(liftFrom({ featured: stats(20, 3, 28, 5), unfeatured: baseline }), null, "1.4x views, 1.25x clicks");
  assert.equal(liftFrom({ featured: stats(20, 3, 60, 20), unfeatured: stats(100, 10, 0, 0) }), null, "no baseline activity");
});

test("a buyer's own listing: 2+ featured days and 1.2x or more", () => {
  const report = { unfeatured: baseline, purchases: [purchase("a", stats(1, 1, 9, 2)), purchase("b", stats(3, 1, 3, 0)), purchase("c", stats(3, 1, 3.9, 0.6))] };
  assert.equal(listingLift(report, "a"), null, "one featured day");
  assert.equal(listingLift(report, "b"), null, "same as average");
  assert.deepEqual(listingLift(report, "c"), { metric: "views", times: 1.3 });
  assert.equal(listingLift(report, "missing"), null);
});

test("the results email states the buyer's own lift while featured, and the site-wide one with the offer", () => {
  const base = { jobId: "j", title: "Role", company: "Co", results: { impressions: 40, views: 9, applyClicks: 3, applications: 1 }, origin: "https://ugc.community",
    optOutUrl: "https://ugc.community/x", postalAddress: "Addr", emailApply: true, daysLive: 3 };
  const featured = resultsEmail({ ...base, featuredUntil: "2027-01-07T00:00:00.000Z", offer: null, lift: null, ownLift: { metric: "views", times: 2.4 } });
  assert.match(featured.html, /Since it was featured, it has had 2\.4× the views of an average standard listing, per day\./);
  const plain = resultsEmail({ ...base, featuredUntil: "2027-01-07T00:00:00.000Z", offer: null, lift: null, ownLift: null });
  assert.doesNotMatch(plain.html, /Since it was featured/);
  const offer = resultsEmail({ ...base, featuredUntil: null, offer: { featuredCents: 9900, boostCents: 14900 }, lift: { metric: "apply clicks", times: 3 } });
  assert.ok(offer.html.includes(liftSentence({ metric: "apply clicks", times: 3 })));
});
