import { after, before, test } from "node:test";
import { postedListing } from "./posted-listing";
import assert from "node:assert/strict";
import { Miniflare } from "miniflare";
import type { D1Database } from "@/cloudflare-env";
import type { BoardJob } from "./model";
import { reviewJob, submitDirectJob, type ReviewInput } from "./store";
import { listBoardJobs, boardFilterSnapshot } from "./search";
import { applyAgentDecision } from "./agent-review";
import { applyJobBoardMigrations } from "./test-migrations";
import { featuredJobs } from "./showcase";
import {
  activeFeaturedCount, createFeaturedCheckout, currentFeaturedPrice, featurableJob, FeatureUnavailable, FEATURED_BASE_CENTS, FEATURED_DAYS, FEATURED_MAX_CENTS,
  FEATURED_STEP_CENTS, featuredPriceCents, markAddedSpotsRefunded, featuredQuote, featuredSpotPrices, priceLabel, recordFeaturedPayment,
  refundRejectedFeatured, verifyStripeSignature, inboxOffer, type CheckoutSession,
} from "./featured";

const mf = new Miniflare({ modules: true, script: "export default { fetch() { return new Response('test'); } }", compatibilityDate: "2026-07-25", d1Databases: ["JOB_BOARD"] });
const db = (await mf.getBindings<{ JOB_BOARD: D1Database }>()).JOB_BOARD;
const future = new Date(Date.now() + 30 * 86400_000).toISOString();
before(async () => {
  await applyJobBoardMigrations(db);
});
after(async () => { await mf.dispose(); });

let counter = 0;
async function submit(user?: string) {
  counter++;
  user ||= `brand-${counter}`; // The daily cap is 5 submissions per account.
  return submitDirectJob(db, {
    contactEmail: "brand@example.com", company: `Brand ${counter}`, title: `Role ${counter}`, description: "Make a product video",
    compensationType: "cash", compensationText: "USD $300 per video", cashAmount: 300, deliverables: "One video", eligibility: "US",
    usageRights: "Organic 30 days", applicationUrl: "https://example.com/apply", applicationEmail: "", closingAt: future,
  }, { id: user, email: "brand@example.com" });
}
async function review(id: string, action: ReviewInput["action"]) {
  const job = await db.prepare("SELECT * FROM board_jobs WHERE id=?").bind(id).first<BoardJob>();
  assert.ok(job);
  await reviewJob(db, { id, expectedUpdatedAt: job.updated_at, action, company: job.company, title: job.title, description: job.description,
    compensationType: job.compensation_type, compensationText: job.compensation_text, cashAmount: job.cash_amount, deliverables: job.deliverables,
    eligibility: job.eligibility, usageRights: job.usage_rights, applicationUrl: job.application_url, closingAt: job.closing_at,
    campaignKey: `campaign-${id}`, notes: "", verified: true });
}
const paid = (jobId: string, id = `cs_${jobId}`, intent = `pi_${jobId}`): CheckoutSession =>
  ({ id, payment_status: "paid", payment_intent: intent, client_reference_id: jobId, metadata: { kind: "featured_listing", job_id: jobId } });
const row = (id: string) => db.prepare("SELECT status, featured_paid_at, featured_until, featured_refunded_at FROM board_jobs WHERE id=?").bind(id)
  .first<{ status: string; featured_paid_at: string | null; featured_until: string | null; featured_refunded_at: string | null }>();

test("only the owner can feature a pending or published direct listing, once", async () => {
  const id = await submit("brand-user");
  assert.equal((await featurableJob(db, id, "brand-user")).id, id);
  await assert.rejects(featurableJob(db, id, "someone-else"), FeatureUnavailable);
  await recordFeaturedPayment(db, paid(id));
  await assert.rejects(featurableJob(db, id, "brand-user"), /already featured/);
});

test("payment during review starts the feature window at publication", async () => {
  const id = await submit();
  const result = await recordFeaturedPayment(db, paid(id));
  assert.equal(result.handled && result.refund, null);
  assert.equal((await row(id))?.featured_until, null, "not featured while still in review");
  // Stripe retries are idempotent.
  await recordFeaturedPayment(db, paid(id));
  await review(id, "publish");
  const after = await row(id);
  assert.ok(after?.featured_until);
  const days = (Date.parse(after.featured_until) - Date.now()) / 86400_000;
  assert.ok(days > FEATURED_DAYS - 0.01 && days <= FEATURED_DAYS);
});

test("featured listings sort first and expire the cached feed when the feature ends", async () => {
  const plain = await submit(), featured = await submit();
  await review(featured, "publish");
  await review(plain, "publish");
  await recordFeaturedPayment(db, paid(featured));
  const { jobs } = await listBoardJobs(db, { q: "", pay: "", page: 1 });
  const featuredRows = jobs.filter(job => job.featured_until && job.featured_until > new Date().toISOString());
  assert.deepEqual(jobs.slice(0, featuredRows.length).map(job => job.id), featuredRows.map(job => job.id));
  assert.ok(featuredRows.some(job => job.id === featured));
  assert.ok(jobs.findIndex(job => job.id === featured) < jobs.findIndex(job => job.id === plain));
  const snapshot = await boardFilterSnapshot(db);
  assert.ok(snapshot.validUntil <= Date.parse((await row(featured))!.featured_until!));
  // Well after the window, the order falls back to publication date.
  const { jobs: laterJobs } = await listBoardJobs(db, { q: "", pay: "", page: 1 }, new Date(Date.now() + 15 * 86400_000).toISOString());
  assert.ok(laterJobs.findIndex(job => job.id === plain) < laterJobs.findIndex(job => job.id === featured));
});

test("featured listings rank by payment time, newest first, not by publication date", async () => {
  const early = await submit(), late = await submit();
  await review(early, "publish");
  await review(late, "publish");
  // The later-published listing pays first; the earlier-published one pays after it and must rank above it.
  await recordFeaturedPayment(db, paid(late), new Date(Date.now() - 60_000).toISOString());
  await recordFeaturedPayment(db, paid(early), new Date().toISOString());
  const { jobs } = await listBoardJobs(db, { q: "", pay: "", page: 1 });
  assert.ok(jobs.findIndex(job => job.id === early) < jobs.findIndex(job => job.id === late));
});

test("rejected paid listings are refunded once; second payments and payments for rejected listings are refunded", async () => {
  const calls: { url: string; body: string; key: string | null }[] = [];
  const fetcher = (async (url: string, init: RequestInit) => {
    calls.push({ url, body: String(init.body), key: new Headers(init.headers).get("Idempotency-Key") });
    return Response.json({ id: "re_1", status: "succeeded" });
  }) as unknown as typeof fetch;
  const id = await submit();
  await recordFeaturedPayment(db, paid(id));
  await review(id, "reject");
  assert.deepEqual(await refundRejectedFeatured(db, "sk_test", fetcher), [id]);
  assert.match(calls[0].body, new RegExp(`payment_intent=pi_${id}`));
  assert.equal(calls[0].key, `featured-refund-pi_${id}`);
  assert.ok((await row(id))?.featured_refunded_at);
  assert.deepEqual(await refundRejectedFeatured(db, "sk_test", fetcher), [], "no double refund");

  const twice = await submit();
  await recordFeaturedPayment(db, paid(twice));
  const second = await recordFeaturedPayment(db, paid(twice, "cs_other", "pi_other"));
  assert.ok(second.handled && second.refund === "pi_other" && second.duplicate);

  const late = await submit();
  await review(late, "reject");
  const result = await recordFeaturedPayment(db, paid(late));
  assert.ok(result.handled && result.refund === `pi_${late}`);
});

test("ignores unrelated or unpaid checkout sessions", async () => {
  const id = await submit();
  assert.equal((await recordFeaturedPayment(db, { ...paid(id), payment_status: "unpaid" })).handled, false);
  assert.equal((await recordFeaturedPayment(db, { ...paid(id), metadata: { kind: "other", job_id: id } })).handled, false);
  assert.equal((await row(id))?.featured_paid_at, null);
});

test("checkout session carries the job, price and an idempotency key", async () => {
  let request: { url: string; body: URLSearchParams; key: string | null } | null = null;
  const fetcher = (async (url: string, init: RequestInit) => {
    request = { url, body: new URLSearchParams(String(init.body)), key: new Headers(init.headers).get("Idempotency-Key") };
    return Response.json({ id: "cs_1", url: "https://checkout.stripe.com/c/pay/cs_1" });
  }) as unknown as typeof fetch;
  const id = await submit("brand-user");
  const job = await featurableJob(db, id, "brand-user");
  const session = await createFeaturedCheckout("sk_test", { job, email: "brand@example.com", origin: "https://ugc.community", priceCents: 12400 }, fetcher);
  assert.equal(session.url, "https://checkout.stripe.com/c/pay/cs_1");
  const sent = request!;
  assert.equal(sent.url, "https://api.stripe.com/v1/checkout/sessions");
  assert.equal(sent.body.get("metadata[job_id]"), id);
  assert.equal(sent.body.get("line_items[0][price_data][unit_amount]"), "12400");
  assert.equal(sent.body.get("metadata[price_cents]"), "12400");
  assert.equal(sent.body.get("success_url"), "https://ugc.community/dashboard/postings?featured=success");
  assert.ok(sent.key?.startsWith(`featured-checkout-${id}-12400-`), "a new price opens a new checkout");
});

test("a checkout from the job form returns to it, with its own idempotency key", async () => {
  const sent: { body: URLSearchParams; key: string | null }[] = [];
  const fetcher = (async (_url: string, init: RequestInit) => {
    sent.push({ body: new URLSearchParams(String(init.body)), key: new Headers(init.headers).get("Idempotency-Key") });
    return Response.json({ id: "cs_1", url: "https://checkout.stripe.com/c/pay/cs_1" });
  }) as unknown as typeof fetch;
  const id = await submit("brand-user"), job = await featurableJob(db, id, "brand-user");
  const input = { job, email: "brand@example.com", origin: "https://ugc.community", priceCents: 9900 };
  await createFeaturedCheckout("sk_test", { ...input, returnTo: "post-job" }, fetcher);
  await createFeaturedCheckout("sk_test", input, fetcher);
  assert.equal(sent[0].body.get("success_url"), `https://ugc.community/post-job?posted=${id}&featured=success`);
  assert.equal(sent[0].body.get("cancel_url"), `https://ugc.community/post-job?posted=${id}&featured=cancelled`);
  assert.notEqual(sent[0].key, sent[1].key, "Stripe refuses one key with two return pages");
});

test("the posted listing is its owner's, in review, and says whether Featured is paid", async () => {
  const id = await submit("brand-user");
  assert.equal(await postedListing(db, id, "someone-else"), null);
  const before = await postedListing(db, id, "brand-user");
  assert.equal(before?.paid, false);
  assert.ok(before!.cents >= FEATURED_BASE_CENTS);
  await recordFeaturedPayment(db, paid(id));
  assert.equal((await postedListing(db, id, "brand-user"))?.paid, true);
  await db.prepare("UPDATE board_jobs SET status='published' WHERE id=?").bind(id).run();
  assert.equal(await postedListing(db, id, "brand-user"), null, "reviewed: their postings show it");
});

test("verifies Stripe webhook signatures", async () => {
  const secret = "whsec_test", payload = JSON.stringify({ type: "checkout.session.completed" }), t = 1_800_000_000;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = [...new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${t}.${payload}`)))].map(b => b.toString(16).padStart(2, "0")).join("");
  assert.equal(await verifyStripeSignature(payload, `t=${t},v1=${signature}`, secret, t), true);
  assert.equal(await verifyStripeSignature(payload + " ", `t=${t},v1=${signature}`, secret, t), false);
  assert.equal(await verifyStripeSignature(payload, `t=${t},v1=${signature}`, "whsec_wrong", t), false);
  assert.equal(await verifyStripeSignature(payload, `t=${t},v1=${signature}`, secret, t + 3600), false, "replay outside tolerance");
  assert.equal(await verifyStripeSignature(payload, null, secret, t), false);
});

test("price ladder starts at the base, rises per active spot and stops at the cap", () => {
  assert.equal(featuredPriceCents(0), FEATURED_BASE_CENTS);
  assert.equal(featuredPriceCents(1), FEATURED_BASE_CENTS + FEATURED_STEP_CENTS);
  assert.equal(featuredPriceCents(3), FEATURED_BASE_CENTS + 3 * FEATURED_STEP_CENTS);
  assert.equal(featuredPriceCents(1000), FEATURED_MAX_CENTS);
  assert.equal(featuredPriceCents(-2), FEATURED_BASE_CENTS);
  // Never below the most a listing holding a spot paid.
  assert.equal(featuredPriceCents(1, 24900), 24900);
  assert.equal(featuredPriceCents(8, 24900), FEATURED_MAX_CENTS);
  assert.equal(featuredPriceCents(0, 0), FEATURED_BASE_CENTS);
  assert.equal(priceLabel(9900), "$99");
  assert.equal(priceLabel(12450), "$124.50");
});

test("active spots count live features and paid listings in review, not refunded or expired ones", async () => {
  const fresh = new Miniflare({ modules: true, script: "export default { fetch() { return new Response('test'); } }", compatibilityDate: "2026-07-25", d1Databases: ["JOB_BOARD"] });
  try {
    const local = (await fresh.getBindings<{ JOB_BOARD: D1Database }>()).JOB_BOARD;
    await applyJobBoardMigrations(local);
    const now = "2026-12-04T12:00:00.000Z", insert = (id: string, status: string, paid: string | null, until: string | null, refunded: string | null = null) =>
      local.prepare(`INSERT INTO board_jobs (id,status,company,title,description,created_at,updated_at,featured_paid_at,featured_until,featured_refunded_at)
        VALUES (?,?,'Brand','Role','Brief',?,?,?,?,?)`).bind(id, status, now, now, paid, until, refunded);
    await local.batch([
      insert("live", "published", now, "2026-12-10T00:00:00.000Z"),
      insert("in-review", "pending_review", now, null),
      insert("expired", "published", now, "2026-12-01T00:00:00.000Z"),
      insert("refunded", "rejected", now, null, now),
      insert("rejected-unrefunded", "rejected", now, null),
      insert("unpaid", "published", null, null),
    ]);
    assert.equal(await activeFeaturedCount(local, now), 2);
    assert.deepEqual(await currentFeaturedPrice(local, now), { cents: FEATURED_BASE_CENTS + 2 * FEATURED_STEP_CENTS, activeFeatured: 2 });
    // A listing holding a spot at $249 sets the floor; expired or refunded ones paid more but don't count.
    await local.batch([
      local.prepare("UPDATE board_jobs SET featured_amount_cents=24900 WHERE id='live'"),
      local.prepare("UPDATE board_jobs SET featured_amount_cents=29900 WHERE id IN ('expired','refunded')"),
    ]);
    assert.deepEqual(await currentFeaturedPrice(local, now), { cents: 24900, activeFeatured: 2 });
  } finally { await fresh.dispose(); }
});

test("records the amount actually paid", async () => {
  const id = await submit();
  await recordFeaturedPayment(db, { ...paid(id), amount_total: 14900 });
  assert.equal((await db.prepare("SELECT featured_amount_cents AS c FROM board_jobs WHERE id=?").bind(id).first<{ c: number }>())?.c, 14900);
});

test("the review agent can't reject or close a paid Featured listing: a person decides the refund", async () => {
  const id = await submit();
  await recordFeaturedPayment(db, paid(id));
  const job = await db.prepare("SELECT * FROM board_jobs WHERE id=?").bind(id).first<BoardJob>();
  assert.ok(job);
  const decision = (action: "reject" | "close" | "defer") => ({
    checkedAt: new Date().toISOString(), evidence: [],
    review: { id, expectedUpdatedAt: job.updated_at, action, company: job.company, title: job.title, description: job.description,
      compensationType: job.compensation_type, compensationText: job.compensation_text, cashAmount: job.cash_amount, deliverables: job.deliverables,
      eligibility: job.eligibility, usageRights: job.usage_rights, applicationUrl: job.application_url, closingAt: job.closing_at,
      campaignKey: `campaign-${id}`, notes: "Looks like a platform signup, not a brief.", verified: false },
  });
  await assert.rejects(applyAgentDecision(db, decision("reject")), /Paid Featured listing: reject needs manual review/);
  await assert.rejects(applyAgentDecision(db, decision("close")), /Paid Featured listing: close needs manual review/);
  assert.equal((await row(id))?.status, "pending_review", "nothing changed");
  const calls: string[] = [];
  const fetcher = (async (url: string) => { calls.push(url); return Response.json({ id: "re_1", status: "succeeded" }); }) as unknown as typeof fetch;
  assert.deepEqual(await refundRejectedFeatured(db, "sk_test", fetcher, id), []);
  assert.equal(calls.length, 0, "and nothing is refunded");
  await applyAgentDecision(db, decision("defer"));
  assert.equal((await row(id))?.featured_refunded_at, null, "the agent may still leave it pending");
});

test("several spots bought together are priced one ladder step each", () => {
  assert.deepEqual(featuredSpotPrices(0, 3), { each: [FEATURED_BASE_CENTS, FEATURED_BASE_CENTS + FEATURED_STEP_CENTS, FEATURED_BASE_CENTS + 2 * FEATURED_STEP_CENTS], total: 3 * FEATURED_BASE_CENTS + 3 * FEATURED_STEP_CENTS });
  assert.deepEqual(featuredSpotPrices(0, 1).each, [featuredPriceCents(0)]);
  assert.ok(featuredSpotPrices(30, 2).each.every(cents => cents === FEATURED_MAX_CENTS), "capped");
});

test("a multi-spot payment holds that many spots and raises the price by that many steps", async () => {
  const before = await currentFeaturedPrice(db);
  const id = await submit();
  await review(id, "publish");
  const session = paid(id, `cs_multi_${id}`, `pi_multi_${id}`);
  session.metadata = { ...session.metadata, spots: "3" };
  session.amount_total = featuredSpotPrices(before.activeFeatured, 3).total;
  await recordFeaturedPayment(db, session);
  const stored = await db.prepare("SELECT featured_spots FROM board_jobs WHERE id=?").bind(id).first<{ featured_spots: number }>();
  assert.equal(stored?.featured_spots, 3);
  const after = await currentFeaturedPrice(db);
  assert.equal(after.activeFeatured, before.activeFeatured + 3);
  assert.equal(await activeFeaturedCount(db), before.activeFeatured + 3);
  // The floor is the most one spot cost, not the whole multi-spot payment.
  assert.ok(after.cents <= FEATURED_MAX_CENTS);
  assert.equal((await featuredQuote(db, 1)).each[0], after.cents);
});

test("checkout for several spots names the count and charges the total", async () => {
  let sent: URLSearchParams | undefined;
  const fetcher = (async (_url: string, init?: RequestInit) => { sent = init?.body as URLSearchParams; return Response.json({ id: "cs_x", url: "https://checkout.stripe.com/x" }); }) as typeof fetch;
  await createFeaturedCheckout("sk_test_x", { job: { id: "job-x", title: "T", company: "C", status: "published", submitter_user_id: "u", closing_at: null, featured_paid_at: null, featured_refunded_at: null }, email: "b@example.com", origin: "https://ugc.community", priceCents: 34800, spots: 3 }, fetcher);
  assert.equal(sent?.get("metadata[spots]"), "3");
  assert.equal(sent?.get("line_items[0][price_data][unit_amount]"), "34800");
  assert.match(sent?.get("line_items[0][price_data][product_data][name]") || "", /3 spots/);
});

test("a live featured listing can add spots; each purchase holds its own 14 days", async () => {
  const id = await submit("adder");
  await assert.rejects(featurableJob(db, id, "adder", undefined, "add"), /live featured/, "not featured yet");
  await recordFeaturedPayment(db, paid(id));
  await assert.rejects(featurableJob(db, id, "adder", undefined, "add"), /once the listing is live/, "paid but still in review");
  await review(id, "publish");
  await assert.rejects(featurableJob(db, id, "adder"), /already featured/, "a second first feature is still refused");
  assert.equal((await featurableJob(db, id, "adder", undefined, "add")).id, id);
  await assert.rejects(featurableJob(db, id, "someone-else", undefined, "add"), /not found/);

  const before = await activeFeaturedCount(db);
  const add: CheckoutSession = { ...paid(id, `cs_add_${id}`, `pi_add_${id}`), amount_total: 34800, metadata: { kind: "featured_listing", job_id: id, mode: "add", spots: "2" } };
  const result = await recordFeaturedPayment(db, add);
  assert.ok(result.handled && result.refund === null, "kept");
  await recordFeaturedPayment(db, add); // Stripe retry: no second row
  assert.equal(await activeFeaturedCount(db), before + 2);
  const first = await row(id);
  assert.ok(first?.featured_until, "first feature unchanged");
  const extra = await db.prepare("SELECT spots, until FROM board_featured_spots WHERE job_id=?").bind(id).all<{ spots: number; until: string }>();
  assert.equal(extra.results.length, 1);
  assert.equal(extra.results[0].spots, 2);
  assert.ok(Math.abs((Date.parse(extra.results[0].until) - Date.now()) / 86400_000 - FEATURED_DAYS) < 0.01, "14 days from payment");

  // The rail shows 3 cards (1 + 2) now, and 2 once the first feature ends while the extra spots still run.
  const now = new Date().toISOString();
  assert.equal((await featuredJobs(db, 50, now)).find(job => job.id === id)?.featured_spots, 3);
  const later = new Date(Date.parse(first!.featured_until!) + 60_000).toISOString();
  if (later < extra.results[0].until) assert.equal((await featuredJobs(db, 50, later)).find(job => job.id === id)?.featured_spots, 2);
  const afterAll = new Date(Date.parse(extra.results[0].until) + 60_000).toISOString();
  assert.equal((await featuredJobs(db, 50, afterAll)).find(job => job.id === id), undefined);
});

test("extra spots paid for a listing that closed meanwhile are refunded and stop counting", async () => {
  const id = await submit("closer");
  await recordFeaturedPayment(db, paid(id));
  await review(id, "publish");
  await db.prepare("UPDATE board_jobs SET closing_at=? WHERE id=?").bind(new Date(Date.now() - 1000).toISOString(), id).run();
  const before = await activeFeaturedCount(db);
  const add: CheckoutSession = { ...paid(id, `cs_add_${id}`, `pi_add_${id}`), metadata: { kind: "featured_listing", job_id: id, mode: "add", spots: "1" } };
  const result = await recordFeaturedPayment(db, add);
  assert.ok(result.handled && result.refund === `pi_add_${id}`);
  assert.ok(result.handled && "added" in result && result.added === `cs_add_${id}`);
  await markAddedSpotsRefunded(db, `cs_add_${id}`);
  assert.equal(await activeFeaturedCount(db), before, "a refunded extra spot no longer holds a place");
  assert.equal((await row(id))?.featured_refunded_at, null, "the first feature is not refunded");
});

test("add-spot checkout is labelled, carries the mode and returns to the added note", async () => {
  let sent: URLSearchParams | undefined;
  const fetcher = (async (_url: string, init?: RequestInit) => { sent = init?.body as URLSearchParams; return Response.json({ id: "cs_y", url: "https://checkout.stripe.com/y" }); }) as typeof fetch;
  await createFeaturedCheckout("sk_test_x", { job: { id: "job-y", title: "T", company: "C", status: "published", submitter_user_id: "u", closing_at: null, featured_paid_at: "x", featured_refunded_at: null }, email: "b@example.com", origin: "https://ugc.community", priceCents: 12400, spots: 1, mode: "add" }, fetcher);
  assert.equal(sent?.get("metadata[mode]"), "add");
  assert.match(sent?.get("line_items[0][price_data][product_data][name]") || "", /1 more featured spot/);
  assert.match(sent?.get("success_url") || "", /featured=added/);
});

test("a link-only listing featured with the inbox switch on moves to quick apply at the poster's email", async () => {
  const applyTo = (id: string) => db.prepare("SELECT application_email, application_url FROM board_jobs WHERE id=?").bind(id).first<{ application_email: string | null; application_url: string }>();
  let sent: URLSearchParams | null = null, key: string | null = null;
  const fetcher = (async (_url: string, init: RequestInit) => {
    sent = new URLSearchParams(String(init.body)); key = new Headers(init.headers).get("Idempotency-Key");
    return Response.json({ id: "cs_inbox", url: "https://checkout.stripe.com/c/pay/cs_inbox" });
  }) as unknown as typeof fetch;

  const id = await submit("inbox-user");
  const job = await featurableJob(db, id, "inbox-user");
  assert.equal(inboxOffer(job), "brand@example.com", "a link-only listing is offered the switch");
  await createFeaturedCheckout("sk_test", { job, email: "brand@example.com", origin: "https://ugc.community", priceCents: 9900, inbox: true }, fetcher);
  assert.equal(sent!.get("metadata[inbox]"), "1");
  assert.ok(key!.includes("-inbox-"), "switching on or off opens its own checkout");
  assert.deepEqual([...sent!.keys()].filter(name => name.startsWith("metadata[")).sort(),
    ["metadata[inbox]", "metadata[job_id]", "metadata[kind]", "metadata[price_cents]", "metadata[spots]"], "only a yes/no goes to Stripe; the address is read from the listing when paid");

  // Nothing changes until it's paid.
  assert.equal((await applyTo(id))?.application_email, null);
  await recordFeaturedPayment(db, { ...paid(id), metadata: { kind: "featured_listing", job_id: id, inbox: "1" } });
  assert.deepEqual({ ...(await applyTo(id)) }, { application_email: "brand@example.com", application_url: "https://example.com/apply" }, "quick apply on, the brand's page kept");

  // Switch off: the listing stays link-only.
  const kept = await submit("inbox-off");
  await recordFeaturedPayment(db, paid(kept));
  assert.equal((await applyTo(kept))?.application_email, null);

  // An inbox the brand already chose is never replaced, and isn't offered a switch.
  const quick = await submit("inbox-own");
  await db.prepare("UPDATE board_jobs SET application_email='casting@brand.example' WHERE id=?").bind(quick).run();
  const quickJob = await featurableJob(db, quick, "inbox-own");
  assert.equal(inboxOffer(quickJob), null);
  sent = null;
  await createFeaturedCheckout("sk_test", { job: quickJob, email: "brand@example.com", origin: "https://ugc.community", priceCents: 9900, inbox: true }, fetcher);
  assert.equal(sent!.get("metadata[inbox]"), null);
  await recordFeaturedPayment(db, { ...paid(quick), metadata: { kind: "featured_listing", job_id: quick, inbox: "1" } });
  assert.equal((await applyTo(quick))?.application_email, "casting@brand.example");

  // A payment that gets refunded (the listing closed meanwhile) doesn't switch it.
  const closed = await submit("inbox-closed");
  await db.prepare("UPDATE board_jobs SET status='closed' WHERE id=?").bind(closed).run();
  const refunded = await recordFeaturedPayment(db, { ...paid(closed), metadata: { kind: "featured_listing", job_id: closed, inbox: "1" } });
  assert.ok(refunded.handled && refunded.refund);
  assert.equal((await applyTo(closed))?.application_email, null);
});
