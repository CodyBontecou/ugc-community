import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { Miniflare } from "miniflare";
import type { D1Database } from "@/cloudflare-env";
import type { BoardJob } from "./model";
import { reviewJob, submitDirectJob } from "./store";
import { applyJobBoardMigrations } from "./test-migrations";
import {
  createFeaturedCheckout, FEATURED_BASE_CENTS, FEATURED_DAYS, FEATURED_SPOTS, FEATURED_STEP_CENTS, FeatureUnavailable, markRenewalRefunded,
  inboxOffer, recordFeaturedPayment, renewableJob, renewalQuote, type CheckoutSession,
} from "./featured";
import { renewalEmail, sendDueRenewalEmails, RENEW_NOTICE_DAYS } from "./renewal-email";
import { optOutOfResults, resultsToken } from "./results-email";
import { featuredReport } from "@/lib/analytics/featured-report";

const mf = new Miniflare({ modules: true, script: "export default { fetch() { return new Response('test'); } }", compatibilityDate: "2026-07-25", d1Databases: ["JOB_BOARD"] });
const db = (await mf.getBindings<{ JOB_BOARD: D1Database }>()).JOB_BOARD;
const DAY = 86400_000;
const at = (days: number) => new Date(Date.now() + days * DAY).toISOString();
before(async () => { await applyJobBoardMigrations(db); });
after(async () => { await mf.dispose(); });

let counter = 0;
async function featuredListing({ email = "brand@example.com", endsIn = 1, closesIn = 2, cents = FEATURED_BASE_CENTS } = {}) {
  counter++;
  const user = `brand-${counter}`;
  const id = await submitDirectJob(db, {
    contactEmail: email, company: `Brand ${counter}`, title: `Role ${counter}`, description: "Make a product video",
    compensationType: "cash", compensationText: "USD $100 per video", cashAmount: 100, deliverables: "One video", eligibility: "US",
    usageRights: "Organic 30 days", applicationUrl: "https://example.com/apply", applicationEmail: "", closingAt: at(30),
  }, { id: user, email });
  const job = await db.prepare("SELECT * FROM board_jobs WHERE id=?").bind(id).first<BoardJob>();
  assert.ok(job);
  await reviewJob(db, { id, expectedUpdatedAt: job.updated_at, action: "publish", company: job.company, title: job.title, description: job.description,
    compensationType: job.compensation_type, compensationText: job.compensation_text, cashAmount: job.cash_amount, deliverables: job.deliverables,
    eligibility: job.eligibility, usageRights: job.usage_rights, applicationUrl: job.application_url, closingAt: job.closing_at,
    campaignKey: `campaign-${id}`, notes: "", verified: true });
  await recordFeaturedPayment(db, { id: `cs_${id}`, payment_status: "paid", payment_intent: `pi_${id}`, client_reference_id: id, amount_total: cents, metadata: { kind: "featured_listing", job_id: id } });
  // Move the feature (and the listing's closing date) to where the test needs them.
  await db.prepare("UPDATE board_jobs SET featured_until=?, closing_at=? WHERE id=?").bind(at(endsIn), at(closesIn), id).run();
  return { id, user };
}
const renewal = (jobId: string, n = 1, cents = FEATURED_BASE_CENTS): CheckoutSession => ({
  id: `cs_renew_${jobId}_${n}`, payment_status: "paid", payment_intent: `pi_renew_${jobId}_${n}`, client_reference_id: jobId, amount_total: cents,
  metadata: { kind: "featured_listing", job_id: jobId, mode: "renew" },
});
const cols = (id: string) => db.prepare("SELECT featured_until, closing_at, featured_renewal_email_for FROM board_jobs WHERE id=?").bind(id)
  .first<{ featured_until: string | null; closing_at: string | null; featured_renewal_email_for: string | null }>();
/** Ends every other feature, so spot counts and prices in a test only see its own listings. */
const clearOthers = (...keep: string[]) => db.prepare(`UPDATE board_jobs SET featured_until=? WHERE featured_until IS NOT NULL AND id NOT IN (${keep.map(() => "?").join(",") || "''"})`)
  .bind(at(-30), ...keep).run();

test("only the owner of a live listing that was featured can renew it", async () => {
  const { id, user } = await featuredListing();
  assert.equal((await renewableJob(db, id, user)).id, id);
  await assert.rejects(renewableJob(db, id, "someone-else"), FeatureUnavailable);
  await db.prepare("UPDATE board_jobs SET featured_refunded_at=? WHERE id=?").bind(at(0), id).run();
  await assert.rejects(renewableJob(db, id, user), /no longer be featured/);
  const closed = await featuredListing({ closesIn: -1 });
  await assert.rejects(renewableJob(db, closed.id, closed.user), /closed/);
});

test("renewing keeps the price paid while the feature runs and for a week after, then pays today's price", async () => {
  const { id, user } = await featuredListing({ endsIn: 1 });
  // Three more live features push today's ladder price up; the renewing brand keeps its $99.
  const others = [await featuredListing({ endsIn: 10, cents: 12400 }), await featuredListing({ endsIn: 10, cents: 14900 }), await featuredListing({ endsIn: 10, cents: 17400 })];
  await clearOthers(id, ...others.map(o => o.id));
  const running = await renewalQuote(db, await renewableJob(db, id, user));
  assert.deepEqual({ cents: running.cents, keepsPrice: running.keepsPrice, holding: running.holding, spotFree: running.spotFree }, { cents: FEATURED_BASE_CENTS, keepsPrice: true, holding: true, spotFree: true });
  await db.prepare("UPDATE board_jobs SET featured_until=? WHERE id=?").bind(at(-3), id).run();
  assert.equal((await renewalQuote(db, await renewableJob(db, id, user))).cents, FEATURED_BASE_CENTS, "ended 3 days ago: still its price");
  await db.prepare("UPDATE board_jobs SET featured_until=? WHERE id=?").bind(at(-10), id).run();
  const late = await renewalQuote(db, await renewableJob(db, id, user));
  assert.equal(late.keepsPrice, false);
  assert.equal(late.cents, 17400 + 0 * FEATURED_STEP_CENTS, "today's price: the ladder, raised to the most a held spot paid");
  assert.equal(late.holding, false);
});

test("an ended feature can't renew while every spot is taken", async () => {
  const { id, user } = await featuredListing({ endsIn: -1 });
  const full = [];
  for (let i = 0; i < FEATURED_SPOTS; i++) full.push(await featuredListing({ endsIn: 10 }));
  await clearOthers(id, ...full.map(f => f.id));
  assert.equal((await renewalQuote(db, await renewableJob(db, id, user))).spotFree, false);
  await clearOthers(id);
});

test("a renewal starts where the running feature ends, keeps the listing open, and Stripe retries change nothing", async () => {
  const { id } = await featuredListing({ endsIn: 1, closesIn: 2 });
  const before = await cols(id);
  const result = await recordFeaturedPayment(db, renewal(id));
  assert.equal(result.handled && result.refund, null);
  const afterOne = await cols(id);
  assert.equal(Date.parse(afterOne!.featured_until!) - Date.parse(before!.featured_until!), FEATURED_DAYS * DAY);
  assert.equal(afterOne!.closing_at, afterOne!.featured_until, "closing date pushed out to the new end");
  await recordFeaturedPayment(db, renewal(id));
  assert.deepEqual(await cols(id), afterOne, "retry is a no-op");
  // A second renewal stacks after the first.
  await recordFeaturedPayment(db, renewal(id, 2));
  assert.equal(Date.parse((await cols(id))!.featured_until!) - Date.parse(afterOne!.featured_until!), FEATURED_DAYS * DAY);
  const rows = await db.prepare("SELECT COUNT(*) AS n FROM board_featured_renewals WHERE job_id=?").bind(id).first<{ n: number }>();
  assert.equal(rows?.n, 2);
});

test("a renewal after the feature ended starts at payment", async () => {
  const { id } = await featuredListing({ endsIn: -2, closesIn: 20 });
  const now = new Date().toISOString();
  await recordFeaturedPayment(db, renewal(id), now);
  const row = await cols(id);
  assert.equal(Date.parse(row!.featured_until!) - Date.parse(now), FEATURED_DAYS * DAY);
  assert.ok(row!.closing_at! > row!.featured_until!, "a later closing date is left alone");
});

test("a renewal paid for a listing that closed meanwhile is refunded once and extends nothing", async () => {
  const { id } = await featuredListing({ endsIn: 1, closesIn: 2 });
  await db.prepare("UPDATE board_jobs SET closing_at=? WHERE id=?").bind(at(-0.1), id).run();
  const before = await cols(id);
  const result = await recordFeaturedPayment(db, renewal(id));
  assert.ok(result.handled && "renewed" in result);
  assert.equal(result.handled && result.refund, `pi_renew_${id}_1`);
  assert.deepEqual(await cols(id), before);
  if (result.handled && "renewed" in result) await markRenewalRefunded(db, result.renewed);
  const retry = await recordFeaturedPayment(db, renewal(id));
  assert.equal(retry.handled && retry.refund, null, "already refunded");
});

test("renewal checkout is labelled, carries the mode and returns to the renewed note", async () => {
  const { id, user } = await featuredListing();
  let body: URLSearchParams | null = null;
  const fetcher = (async (_url: string, init: RequestInit) => { body = new URLSearchParams(String(init.body)); return Response.json({ id: "cs_r", url: "https://checkout.stripe.com/r" }); }) as unknown as typeof fetch;
  await createFeaturedCheckout("sk_test", { job: await renewableJob(db, id, user), email: "brand@example.com", origin: "https://ugc.community", priceCents: 9900, mode: "renew", boost: true }, fetcher);
  const sent = body! as URLSearchParams;
  assert.equal(sent.get("metadata[mode]"), "renew");
  assert.equal(sent.get("metadata[boost]"), null, "a renewal is never a Boost");
  assert.equal(sent.get("line_items[0][price_data][unit_amount]"), "9900");
  assert.match(sent.get("line_items[0][price_data][product_data][name]") || "", /renewal/);
  assert.match(sent.get("success_url") || "", /featured=renewed/);
});

test("the featured report counts renewal revenue and the renewed days as featured", async () => {
  const { id } = await featuredListing({ endsIn: 1, closesIn: 2 });
  const before = await featuredReport(db, { days: 30 });
  await recordFeaturedPayment(db, renewal(id, 1, 9900));
  const report = await featuredReport(db, { days: 30 });
  assert.equal(report.revenue.grossCents - before.revenue.grossCents, 9900);
  assert.equal(report.revenue.purchases - before.revenue.purchases, 1);
  const row = report.purchases.find(p => p.id === id);
  assert.equal(row?.renewals, 1);
  assert.equal(row?.amountCents, FEATURED_BASE_CENTS + 9900);
});

test("the reminder goes out once per feature window, two days before it ends, and again before a renewed end", async () => {
  await clearOthers();
  const soon = await featuredListing({ email: "soon@example.com", endsIn: 1.5, closesIn: 3 });
  await featuredListing({ email: "later@example.com", endsIn: RENEW_NOTICE_DAYS + 3, closesIn: 20 });
  const sent: { to: string; subject: string; html: string; headers: Record<string, string> }[] = [];
  const options = { secret: "test-secret", postalAddress: "1 Test St" };
  const first = await sendDueRenewalEmails(db, async message => { sent.push(message); }, options);
  assert.equal(first.sent, 1);
  assert.deepEqual(sent.map(m => m.to), ["soon@example.com"]);
  assert.match(sent[0].html, /offer=1/);
  assert.match(sent[0].html, /utm_campaign=featured-renewal/);
  assert.match(sent[0].html, /\$99<\/strong>, the same as you paid/);
  assert.ok(sent[0].headers["List-Unsubscribe"]);
  assert.equal((await sendDueRenewalEmails(db, async message => { sent.push(message); }, options)).sent, 0, "once per window");
  // Renewed: the new end is two weeks out, so nothing yet; near it, one more reminder.
  await recordFeaturedPayment(db, renewal(soon.id));
  const renewedUntil = (await cols(soon.id))!.featured_until!;
  assert.equal((await sendDueRenewalEmails(db, async message => { sent.push(message); }, options)).sent, 0);
  const near = new Date(Date.parse(renewedUntil) - DAY);
  assert.equal((await sendDueRenewalEmails(db, async message => { sent.push(message); }, options, near)).sent, 1);
  assert.equal(sent.length, 2);
});

test("the reminder respects the listing-email opt-out and needs the postal address", async () => {
  await clearOthers();
  const { id } = await featuredListing({ email: "quiet@example.com", endsIn: 1, closesIn: 3 });
  assert.equal((await sendDueRenewalEmails(db, async () => {}, { secret: "s", postalAddress: "" })).status, "not-configured");
  assert.ok(await optOutOfResults(db, "test-secret", await resultsToken("test-secret", id)));
  const sent: unknown[] = [];
  await sendDueRenewalEmails(db, async message => { sent.push(message); }, { secret: "test-secret", postalAddress: "1 Test St" });
  assert.equal(sent.length, 0);
});

test("a failed send is released for the next run", async () => {
  await clearOthers();
  const { id } = await featuredListing({ email: "flaky@example.com", endsIn: 1, closesIn: 3 });
  const failed = await sendDueRenewalEmails(db, async () => { throw new Error("down"); }, { secret: "test-secret", postalAddress: "1 Test St" });
  assert.equal(failed.failed, 1);
  assert.equal((await cols(id))!.featured_renewal_email_for, null);
  assert.equal((await sendDueRenewalEmails(db, async () => {}, { secret: "test-secret", postalAddress: "1 Test St" })).sent, 1);
});

test("the email states today's price plainly when the kept price no longer applies", () => {
  const email = renewalEmail({ jobId: "j1", title: "UGC creators", featuredUntil: "2026-12-18T22:27:36.707Z", results: { impressions: 188, views: 84, applyClicks: 21, applications: 0 },
    emailApply: false, cents: 12400, keepsPrice: false, ownLift: null, origin: "https://ugc.community", optOutUrl: "https://ugc.community/x", postalAddress: "1 Test St" });
  assert.match(email.subject, /stops being featured on December 18/);
  assert.match(email.html, /\$124<\/strong>\./);
  assert.doesNotMatch(email.html, /same as you paid/);
  assert.match(email.text, /84 views and 21 apply clicks/);
});

test("renewing a link-only listing with the inbox switch on moves it to quick apply", async () => {
  const { id, user } = await featuredListing({ endsIn: -1 });
  await clearOthers(id);
  assert.equal(inboxOffer(await renewableJob(db, id, user)), "brand@example.com");
  const { metadata } = renewal(id, 7);
  await recordFeaturedPayment(db, { ...renewal(id, 7), metadata: { ...metadata!, inbox: "1" } });
  const row = await db.prepare("SELECT application_email FROM board_jobs WHERE id=?").bind(id).first<{ application_email: string | null }>();
  assert.equal(row?.application_email, "brand@example.com");
  assert.equal(inboxOffer(await renewableJob(db, id, user)), null, "no switch offered once it takes applications");
});
