import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { Miniflare } from "miniflare";
import type { D1Database } from "@/cloudflare-env";
import { applyJobBoardMigrations } from "./test-migrations";
import { submitDirectJob } from "./store";
import { closeListingEarly, extendListing, ListingActionError, relistDraft } from "./listing-actions";
import { canFeature, canRenew, closesLabel, extendedClosing, featureLabel, featurePhase, listingPhase } from "./listing-state";

const mf = new Miniflare({ modules: true, script: "export default { fetch() { return new Response('test'); } }", compatibilityDate: "2026-07-25", d1Databases: ["JOB_BOARD"] });
const db = (await mf.getBindings<{ JOB_BOARD: D1Database }>()).JOB_BOARD;
before(async () => { await applyJobBoardMigrations(db); });
after(async () => { await mf.dispose(); });

const NOW = "2026-12-05T12:00:00.000Z";
const inDays = (days: number) => new Date(Date.parse(NOW) + days * 86400_000).toISOString();

test("a listing's phase follows review, its closing date and closing-soon", () => {
  assert.equal(listingPhase({ status: "pending_review", closingAt: inDays(20) }, NOW), "review");
  assert.equal(listingPhase({ status: "published", closingAt: inDays(20) }, NOW), "live");
  assert.equal(listingPhase({ status: "published", closingAt: inDays(2) }, NOW), "closing");
  assert.equal(listingPhase({ status: "published", closingAt: inDays(-1) }, NOW), "closed");
  assert.equal(listingPhase({ status: "closed", closingAt: inDays(20) }, NOW), "closed");
  assert.equal(listingPhase({ status: "rejected", closingAt: inDays(20) }, NOW), "rejected");
  assert.equal(listingPhase({ status: "mystery", closingAt: null }, NOW), "unavailable");
  assert.equal(closesLabel(inDays(2), NOW), "Closes in 2 days");
  assert.equal(closesLabel(inDays(2.3), NOW), "Closes in 2 days");
  assert.equal(closesLabel(inDays(1.5), NOW), "Closes tomorrow");
  assert.equal(closesLabel(inDays(0.5), NOW), "Closes today");
});

test("featuring reads as pending, active with days left, ended or refunded", () => {
  const base = { status: "published", closingAt: inDays(20) };
  assert.equal(featureLabel({ ...base, featuredPaidAt: NOW }, NOW), "Featured · starts when approved");
  assert.equal(featureLabel({ ...base, featuredPaidAt: NOW, featuredUntil: inDays(9) }, NOW), "Featured · 9 days left");
  assert.equal(featurePhase({ ...base, featuredPaidAt: NOW, featuredUntil: inDays(-1) }, NOW), "ended");
  assert.equal(featureLabel({ ...base, featuredPaidAt: NOW, featuredRefundedAt: NOW }, NOW), "Refunded");
  assert.equal(featureLabel(base, NOW), null);
  assert.equal(canFeature(base, NOW), true);
  assert.equal(canFeature({ ...base, featuredPaidAt: NOW }, NOW), false, "already paid");
  assert.equal(canFeature({ ...base, featuredUntil: inDays(-1), featuredPaidAt: NOW }, NOW), false, "a listing that was featured renews instead");
  assert.equal(canRenew({ ...base, featuredUntil: inDays(-1), featuredPaidAt: NOW }, NOW), true, "renews after it ended");
  assert.equal(canRenew({ ...base, featuredUntil: inDays(2), featuredPaidAt: NOW }, NOW), true, "renews while it runs");
  assert.equal(canRenew({ ...base, featuredPaidAt: NOW }, NOW), false, "paid, still in review: nothing to renew yet");
  assert.equal(canRenew({ ...base, featuredUntil: inDays(2), featuredPaidAt: NOW, featuredRefundedAt: NOW }, NOW), false, "refunded");
  assert.equal(canRenew(base, NOW), false, "never featured");
  assert.equal(canFeature({ status: "rejected", closingAt: inDays(20) }, NOW), false);
});

test("an extension adds two weeks but never past 90 days out", () => {
  assert.equal(extendedClosing({ status: "published", closingAt: inDays(2) }, NOW), inDays(16));
  assert.equal(extendedClosing({ status: "published", closingAt: inDays(80) }, NOW), null);
  assert.equal(extendedClosing({ status: "pending_review", closingAt: inDays(2) }, NOW), null);
});

async function listing(owner: string, status: string, closingAt: string) {
  const id = await submitDirectJob(db, {
    contactEmail: "brand@example.com", company: "Brand", title: "Two GRWM videos", description: "Make two videos",
    compensationType: "cash", compensationText: "USD $300 per video", cashAmount: 300, deliverables: "Two videos", eligibility: "US",
    usageRights: "Organic 30 days", applicationUrl: "https://example.com/apply", applicationEmail: "jobs@example.com", closingAt: inDays(30),
  }, { id: owner, email: "brand@example.com" }, {
    companyWebsite: "https://example.com/", flags: [], applicantCountries: ["US", "SE"],
    terms: { company: "Brand", companyWebsite: "https://example.com/", title: "Two GRWM videos", description: "Make two videos",
      pay: { type: "cash", amount: 300, upTo: null, unit: "per_video", currency: "USD", commissionPercent: null, variable: "", notes: "" },
      deliverables: { videos: 2, per: "total", minSeconds: 15, maxSeconds: 60, platforms: ["tiktok", "instagram"], postedFrom: "brand", revisions: 1, deliveryDays: 7, notes: "" },
      eligibility: { worldwide: false, countries: ["US", "SE"], minAge: 18, languages: ["English"], notes: "" },
      usage: { organic: true, paid: false, whitelisting: false, rawFootage: true, duration: "30_days", exclusivityDays: null, notes: "" },
      applicationUrl: "https://example.com/apply", closingAt: inDays(30) },
  });
  await db.prepare("UPDATE board_jobs SET status=?, closing_at=? WHERE id=?").bind(status, closingAt, id).run();
  return id;
}

test("only the owner can close a live listing early, and only once", async () => {
  const id = await listing("owner-close", "published", inDays(20));
  await assert.rejects(closeListingEarly(db, id, "someone-else", NOW), (error: Error) => error instanceof ListingActionError && error.message === "Listing not found");
  assert.deepEqual(await closeListingEarly(db, id, "owner-close", NOW), { closingAt: NOW });
  await assert.rejects(closeListingEarly(db, id, "owner-close", NOW), /Only a live listing/);
  const pending = await listing("owner-close", "pending_review", inDays(20));
  await assert.rejects(closeListingEarly(db, pending, "owner-close", NOW), /Only a live listing/);
});

test("extending moves the closing date two weeks out, up to the limit", async () => {
  const id = await listing("owner-extend", "published", inDays(2));
  await assert.rejects(extendListing(db, id, "someone-else", NOW), /Listing not found/);
  assert.deepEqual(await extendListing(db, id, "owner-extend", NOW), { closingAt: inDays(16) });
  const stored = await db.prepare("SELECT closing_at FROM board_jobs WHERE id=?").bind(id).first<{ closing_at: string }>();
  assert.equal(stored?.closing_at, inDays(16));
  const far = await listing("owner-extend", "published", inDays(85));
  await assert.rejects(extendListing(db, far, "owner-extend", NOW), /already closes as late/);
});

test("posting again fills the form from the saved terms, for the owner only, without a closing date", async () => {
  const id = await listing("owner-relist", "rejected", inDays(20));
  assert.equal(await relistDraft(db, id, "someone-else"), null);
  const draft = await relistDraft(db, id, "owner-relist");
  assert.ok(draft);
  const values = (name: string) => draft.filter(([key]) => key === name).map(([, value]) => value);
  assert.deepEqual(values("title"), ["Two GRWM videos"]);
  assert.deepEqual(values("payAmount"), ["300"]);
  assert.deepEqual(values("platforms"), ["tiktok", "instagram"]);
  assert.deepEqual(values("countries"), ["US"]);
  assert.deepEqual(values("otherCountries"), ["SE"]);
  assert.deepEqual(values("usageOrganic"), ["on"]);
  assert.deepEqual(values("usagePaid"), []);
  assert.deepEqual(values("applicationEmail"), ["jobs@example.com"]);
  assert.deepEqual(values("closingDate"), []);
});
