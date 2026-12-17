import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { Miniflare } from "miniflare";
import type { D1Database } from "@/cloudflare-env";
import type { BoardJob } from "./model";
import { reviewJob, submitDirectJob } from "./store";
import { applyJobBoardMigrations } from "./test-migrations";
import { createFeaturedCheckout, currentFeaturedPrice, featurableJob, FEATURED_BASE_CENTS, markFeaturedRefunded, recordFeaturedPayment, type CheckoutSession } from "./featured";
import { BOOST_EXTRAS_CENTS, BOOST_SAVING_CENTS, boostPriceCents, recordBoostExtras } from "./boost";
import { optBackIntoResults, optOutOfResults, resultsEmail, resultsToken, sendDueResultsEmails, verifyResultsToken } from "./results-email";

const mf = new Miniflare({ modules: true, script: "export default { fetch() { return new Response('test'); } }", compatibilityDate: "2026-07-25", d1Databases: ["JOB_BOARD"] });
const db = (await mf.getBindings<{ JOB_BOARD: D1Database }>()).JOB_BOARD;
const DAY = 86400_000;
const future = new Date(Date.now() + 30 * DAY).toISOString();
before(async () => { await applyJobBoardMigrations(db); });
after(async () => { await mf.dispose(); });

let counter = 0;
async function submit(email = "brand@example.com") {
  counter++;
  return submitDirectJob(db, {
    contactEmail: email, company: `Brand ${counter}`, title: `Role ${counter}`, description: "Make a product video",
    compensationType: "cash", compensationText: "USD $300 per video", cashAmount: 300, deliverables: "One video", eligibility: "US",
    usageRights: "Organic 30 days", applicationUrl: "https://example.com/apply", applicationEmail: "", closingAt: future,
  }, { id: `brand-${counter}`, email });
}
async function publish(id: string) {
  const job = await db.prepare("SELECT * FROM board_jobs WHERE id=?").bind(id).first<BoardJob>();
  assert.ok(job);
  await reviewJob(db, { id, expectedUpdatedAt: job.updated_at, action: "publish", company: job.company, title: job.title, description: job.description,
    compensationType: job.compensation_type, compensationText: job.compensation_text, cashAmount: job.cash_amount, deliverables: job.deliverables,
    eligibility: job.eligibility, usageRights: job.usage_rights, applicationUrl: job.application_url, closingAt: job.closing_at,
    campaignKey: `campaign-${id}`, notes: "", verified: true });
}
const boostSession = (jobId: string, featuredCents = FEATURED_BASE_CENTS): CheckoutSession => ({
  id: `cs_boost_${jobId}`, payment_status: "paid", payment_intent: `pi_boost_${jobId}`, client_reference_id: jobId, amount_total: boostPriceCents(featuredCents),
  metadata: { kind: "featured_listing", job_id: jobId, boost: "1", featured_cents: String(featuredCents), spots: "1" },
});
const upgradeCols = (id: string) => db.prepare("SELECT highlight_until, bump_until, featured_amount_cents FROM board_jobs WHERE id=?").bind(id)
  .first<{ highlight_until: string | null; bump_until: string | null; featured_amount_cents: number | null }>();

test("Boost costs the featured price plus the add-ons, for less than buying them alone", () => {
  assert.equal(boostPriceCents(9900), 9900 + BOOST_EXTRAS_CENTS);
  assert.ok(BOOST_SAVING_CENTS > 0);
});

test("a Boost checkout charges the bundle and records only the featured part as the featured price", async () => {
  let body: URLSearchParams | null = null;
  const fetcher = (async (_url: string, init: RequestInit) => { body = new URLSearchParams(String(init.body)); return Response.json({ id: "cs_1", url: "https://checkout.stripe.com/x" }); }) as unknown as typeof fetch;
  const id = await submit();
  const job = await featurableJob(db, id, `brand-${counter}`);
  await createFeaturedCheckout("sk_test", { job, email: "brand@example.com", origin: "https://ugc.community", priceCents: 14900, featuredCents: 9900, boost: true }, fetcher);
  const sent = body! as URLSearchParams;
  assert.equal(sent.get("line_items[0][price_data][unit_amount]"), "14900");
  assert.equal(sent.get("metadata[boost]"), "1");
  assert.equal(sent.get("metadata[featured_cents]"), "9900");
  assert.match(sent.get("success_url") || "", /featured=boost/);
});

test("a paid Boost on a live listing features it, highlights it and auto-bumps it; retries change nothing", async () => {
  const id = await submit();
  await publish(id);
  const session = boostSession(id);
  const result = await recordFeaturedPayment(db, session);
  assert.ok(result.handled && !result.refund);
  assert.equal(await recordBoostExtras(db, session, id), true);
  await recordBoostExtras(db, session, id); // webhook retry
  const rows = await db.prepare("SELECT kind, payment_intent, starts_at FROM board_job_upgrades WHERE job_id=? ORDER BY kind").bind(id).all<{ kind: string; payment_intent: string | null; starts_at: string | null }>();
  assert.deepEqual(rows.results.map(r => r.kind), ["bump", "highlight"]);
  assert.ok(rows.results.every(r => r.payment_intent === null && r.starts_at), "started, with no payment of their own");
  const cols = await upgradeCols(id);
  assert.ok(cols?.highlight_until && cols.bump_until);
  assert.equal(cols?.featured_amount_cents, FEATURED_BASE_CENTS, "the add-ons don't raise the featured price floor");
  assert.ok((await currentFeaturedPrice(db)).cents < boostPriceCents(FEATURED_BASE_CENTS));
});

test("a Boost bought during review starts its add-ons at publication", async () => {
  const id = await submit();
  const session = boostSession(id);
  await recordFeaturedPayment(db, session);
  await recordBoostExtras(db, session, id);
  assert.equal((await upgradeCols(id))?.highlight_until, null);
  await publish(id);
  assert.ok((await upgradeCols(id))?.highlight_until);
});

test("refunding a Boost ends its add-ons too", async () => {
  const id = await submit();
  await publish(id);
  const session = boostSession(id);
  await recordFeaturedPayment(db, session);
  await recordBoostExtras(db, session, id);
  await markFeaturedRefunded(db, id);
  const cols = await upgradeCols(id);
  assert.equal(cols?.highlight_until, null);
  assert.equal(cols?.bump_until, null);
});

test("a duplicate Boost payment (second tab) adds nothing", async () => {
  const id = await submit();
  await publish(id);
  await recordFeaturedPayment(db, boostSession(id));
  const second = { ...boostSession(id), id: "cs_second", payment_intent: "pi_second" };
  const result = await recordFeaturedPayment(db, second);
  assert.ok(result.handled && result.duplicate);
  assert.equal(await recordBoostExtras(db, second, id), false);
});

// --- Day-3 results email ---
const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString();
async function liveFor(days: number, email = `brand${counter + 1}@example.com`) {
  const id = await submit(email);
  await publish(id);
  await db.prepare("UPDATE board_jobs SET published_at=? WHERE id=?").bind(ago(days), id).run();
  return id;
}
type Sent = { to: string; subject: string; html: string; headers: Record<string, string> };
const options = { secret: "test-secret", postalAddress: "1 Test St, Testville", origin: "https://ugc.community" };

test("results email goes once to listings live 3+ days, with the Boost offer", async () => {
  await db.prepare("UPDATE board_jobs SET results_email_sent_at='x'").run(); // listings from earlier tests aren't part of this
  const due = await liveFor(4), fresh = await liveFor(1), stale = await liveFor(9);
  await db.prepare("INSERT INTO board_apply_clicks (job_id, day, clicks) VALUES (?, '2026-12-01', 3)").bind(due).run().catch(() => {});
  const sent: Sent[] = [];
  const result = await sendDueResultsEmails(db, async message => { sent.push(message); }, options);
  assert.equal(result.sent, 1);
  assert.deepEqual(sent.map(m => m.headers["X-Listing-ID"]), [due]);
  assert.match(sent[0].html, /Boost this listing/);
  assert.match(sent[0].html, /first 4 days/, "says how long it has really been live");
  assert.match(sent[0].html, /offer=1/);
  assert.match(sent[0].html, /1 Test St, Testville/);
  assert.ok(sent[0].headers["List-Unsubscribe"]);
  const again: Sent[] = [];
  await sendDueResultsEmails(db, async message => { again.push(message); }, options);
  assert.equal(again.length, 0, "never twice");
  for (const id of [fresh, stale]) assert.equal((await db.prepare("SELECT results_email_sent_at AS s FROM board_jobs WHERE id=?").bind(id).first<{ s: string | null }>())?.s, null);
  await db.prepare("UPDATE board_jobs SET results_email_sent_at='x' WHERE id IN (?, ?)").bind(fresh, stale).run();
});

test("a featured listing gets its results without an offer", async () => {
  const id = await liveFor(4);
  await recordFeaturedPayment(db, { id: `cs_f_${id}`, payment_status: "paid", payment_intent: `pi_f_${id}`, metadata: { kind: "featured_listing", job_id: id } });
  const sent: Sent[] = [];
  await sendDueResultsEmails(db, async message => { sent.push(message); }, options);
  assert.equal(sent.length, 1);
  assert.doesNotMatch(sent[0].html, /Boost this listing/);
  assert.match(sent[0].html, /featured until/);
});

test("a failed send is retried on the next run", async () => {
  const id = await liveFor(5);
  await assert.doesNotReject(sendDueResultsEmails(db, async () => { throw new Error("provider down"); }, options));
  assert.equal((await db.prepare("SELECT results_email_sent_at AS s FROM board_jobs WHERE id=?").bind(id).first<{ s: string | null }>())?.s, null);
  const sent: Sent[] = [];
  await sendDueResultsEmails(db, async message => { sent.push(message); }, options);
  assert.equal(sent.length, 1);
});

test("the opt-out link turns results emails off for the address, and back on", async () => {
  const email = "optout@example.com";
  const first = await liveFor(4, email);
  await db.prepare("UPDATE board_jobs SET results_email_sent_at='x' WHERE id=?").bind(first).run();
  const token = await resultsToken(options.secret, first);
  assert.equal(await verifyResultsToken(options.secret, token), first);
  assert.equal(await verifyResultsToken(options.secret, `${first}.forged`), null);
  assert.equal(await verifyResultsToken("other-secret", token), null);
  assert.equal(await optOutOfResults(db, options.secret, token), true);
  const second = await liveFor(4, email);
  const sent: Sent[] = [];
  await sendDueResultsEmails(db, async message => { sent.push(message); }, options);
  assert.equal(sent.length, 0, "opted-out address gets nothing");
  await optBackIntoResults(db, options.secret, token);
  await sendDueResultsEmails(db, async message => { sent.push(message); }, options);
  assert.deepEqual(sent.map(m => m.headers["X-Listing-ID"]), [second]);
});

test("nothing sends without the postal address", async () => {
  assert.equal((await sendDueResultsEmails(db, async () => {}, { ...options, postalAddress: " " })).status, "not-configured");
});

test("the email reads well with no views yet, and escapes the title", () => {
  const { subject, html, text } = resultsEmail({ jobId: "j1", title: "<b>Ad</b> creator", company: "Acme", results: { impressions: 0, views: 0, applyClicks: 0, applications: 0 },
    origin: "https://ugc.community", featuredUntil: null, offer: { featuredCents: 9900, boostCents: 14900 }, lift: null, optOutUrl: "https://ugc.community/x", postalAddress: "Addr", emailApply: true, daysLive: 3.2 });
  assert.match(subject, /after 3 days/);
  assert.doesNotMatch(html, /<b>Ad<\/b>/);
  assert.match(text, /hasn’t had measured views yet/);
  assert.match(html, /\$149/);
  assert.match(html, /Applications/);
});

test("a link-only listing shows clicks to its application page, not an Applications count", () => {
  const { html } = resultsEmail({ jobId: "j2", title: "Link job", company: "Acme", results: { impressions: 5, views: 2, applyClicks: 1, applications: 0 },
    origin: "https://ugc.community", featuredUntil: null, offer: null, lift: null, optOutUrl: "https://ugc.community/x", postalAddress: "Addr", emailApply: false, daysLive: 5.9 });
  assert.match(html, /first 5 days/);
  assert.doesNotMatch(html, />Applications</);
  assert.match(html, /Clicks to your application page/);
});

test("a quick-apply listing with applications links to its applicant inbox", () => {
  const base = { jobId: "j3", title: "Email job", company: "Acme", origin: "https://ugc.community", featuredUntil: null, offer: null, lift: null, optOutUrl: "https://ugc.community/x", postalAddress: "Addr", daysLive: 3 };
  const { html } = resultsEmail({ ...base, results: { impressions: 9, views: 4, applyClicks: 3, applications: 2 }, emailApply: true });
  assert.match(html, /href="https:\/\/ugc\.community\/dashboard\/postings\/j3\/applicants\?utm_source=email[^"]*utm_content=applicants"[^>]*>See your applicants</);
  assert.doesNotMatch(resultsEmail({ ...base, results: { impressions: 9, views: 4, applyClicks: 3, applications: 0 }, emailApply: true }).html, /See your applicants/, "nothing to see yet");
  assert.doesNotMatch(resultsEmail({ ...base, results: { impressions: 9, views: 4, applyClicks: 3, applications: 2 }, emailApply: false }).html, /See your applicants/);
});
