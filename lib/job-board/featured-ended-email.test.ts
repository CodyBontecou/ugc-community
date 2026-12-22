import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { Miniflare } from "miniflare";
import type { D1Database } from "@/cloudflare-env";
import type { BoardJob } from "./model";
import { reviewJob, submitDirectJob } from "./store";
import { applyJobBoardMigrations } from "./test-migrations";
import {
  createFeaturedCheckout, FEATURED_BASE_CENTS, FEATURED_DAYS, FEATURED_SPOTS, FEATURED_STEP_CENTS, FeatureUnavailable, markRenewalRefunded,
  recordFeaturedPayment, renewableJob, renewalQuote, type CheckoutSession,
} from "./featured";
import { featuredEndedEmail, sendDueFeaturedEndedEmails, SEND_WITHIN_DAYS } from "./featured-ended-email";
import { optOutOfResults, resultsToken } from "./results-email";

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
const endedFor = (id: string) => db.prepare("SELECT featured_ended_email_for AS v FROM board_jobs WHERE id=?").bind(id).first<{ v: string | null }>().then(r => r?.v ?? null);
const options = { secret: "test-secret", postalAddress: "1 Test St" };
type Sent = { to: string; subject: string; html: string; text: string; headers: Record<string, string> };

/** featuredListing moves only featured_until; put the start FEATURED_DAYS before it, as in a real feature. */
async function startedBefore(id: string) {
  await db.prepare("UPDATE board_jobs SET published_at=datetime(featured_until, '-14 days'), featured_paid_at=datetime(featured_until, '-14 days') WHERE id=?").bind(id).run();
  await db.prepare("UPDATE board_jobs SET published_at=strftime('%Y-%m-%dT%H:%M:%fZ', published_at), featured_paid_at=strftime('%Y-%m-%dT%H:%M:%fZ', featured_paid_at) WHERE id=?").bind(id).run();
}

async function event(jobId: string, name: string, session: string, occurredAt: string) {
  const id = crypto.randomUUID();
  await db.prepare(`INSERT INTO analytics_events (id, session_id, name, path, source, device, properties, origin, occurred_at, received_at)
    VALUES (?, ?, ?, '/', 'direct', 'mobile', ?, 'browser', ?, ?)`).bind(id, session, name, JSON.stringify({ jobId }), occurredAt, occurredAt).run();
}

test("the summary goes out once after a feature ends, with the featured-period numbers and a renewal at the kept price", async () => {
  await clearOthers();
  const { id } = await featuredListing({ email: "ended@example.com", endsIn: -0.5, closesIn: 20 });
  await featuredListing({ email: "running@example.com", endsIn: 3, closesIn: 20 });
  await startedBefore(id);
  const from = (await db.prepare("SELECT published_at, featured_paid_at FROM board_jobs WHERE id=?").bind(id).first<{ published_at: string; featured_paid_at: string }>())!;
  const inside = new Date(Math.max(Date.parse(from.published_at), Date.parse(from.featured_paid_at)) + 1000).toISOString();
  for (const s of ["a", "b", "c", "d"]) await event(id, "job_impression", s, inside);
  await event(id, "job_impression", "a", inside); // same session counts once
  for (const s of ["a", "b"]) await event(id, "job_brief_open", s, inside);
  await event(id, "apply_click", "a", inside);
  await event(id, "job_brief_open", "late", at(0)); // after the feature ended: not counted
  await db.prepare("INSERT INTO board_apply_clicks (job_id, day, clicks) VALUES (?, ?, 3)").bind(id, inside.slice(0, 10)).run();

  const sent: Sent[] = [];
  const first = await sendDueFeaturedEndedEmails(db, async m => { sent.push(m); }, options);
  assert.equal(first.sent, 1);
  assert.deepEqual(sent.map(m => m.to), ["ended@example.com"]);
  const { html, text, subject } = sent[0];
  assert.match(subject, /while featured: 2 views, 1 apply click/);
  assert.match(text, /\b4\b[\s\S]*Saw it in the feed/);
  assert.match(text, /50%[\s\S]*Open rate/);
  assert.match(text, /\b3\b[\s\S]*Clicks to your application page/);
  assert.match(html, /utm_campaign=featured-ended/);
  assert.match(html, /offer=1/);
  assert.match(html, /\$99<\/strong>, the same as you paid, if you renew by/);
  assert.ok(sent[0].headers["List-Unsubscribe"]);
  assert.equal((await sendDueFeaturedEndedEmails(db, async m => { sent.push(m); }, options)).sent, 0, "once per window");
});

test("a renewed feature isn't summarised until its new end; features ended long ago never are", async () => {
  await clearOthers();
  const { id } = await featuredListing({ email: "renewed@example.com", endsIn: 1, closesIn: 40 });
  await recordFeaturedPayment(db, renewal(id));
  const until = (await cols(id))!.featured_until!;
  const sent: Sent[] = [];
  assert.equal((await sendDueFeaturedEndedEmails(db, async m => { sent.push(m); }, options, new Date(Date.parse(until) - DAY))).sent, 0);
  assert.equal((await sendDueFeaturedEndedEmails(db, async m => { sent.push(m); }, options, new Date(Date.parse(until) + 60_000))).sent, 1);
  assert.equal(await endedFor(id), until);

  await clearOthers();
  await featuredListing({ email: "old@example.com", endsIn: -(SEND_WITHIN_DAYS + 1), closesIn: 20 });
  assert.equal((await sendDueFeaturedEndedEmails(db, async m => { sent.push(m); }, options)).status, "none-due");
});

test("a closed listing gets the numbers without a renewal offer", async () => {
  await clearOthers();
  await featuredListing({ email: "closed@example.com", endsIn: -0.5, closesIn: -0.2 });
  const sent: Sent[] = [];
  assert.equal((await sendDueFeaturedEndedEmails(db, async m => { sent.push(m); }, options)).sent, 1);
  assert.doesNotMatch(sent[0].html, /Feature it again/);
  assert.match(sent[0].html, /The listing has closed/);
  assert.doesNotMatch(sent[0].html, /back among the other listings/, "a closed listing isn't in the feed");
});

test("the summary respects the opt-out, needs the postal address, skips refunds and releases failed sends", async () => {
  await clearOthers();
  const quiet = await featuredListing({ email: "quiet@example.com", endsIn: -0.5, closesIn: 20 });
  assert.ok(await optOutOfResults(db, "test-secret", await resultsToken("test-secret", quiet.id)));
  const refunded = await featuredListing({ email: "refunded@example.com", endsIn: -0.5, closesIn: 20 });
  await db.prepare("UPDATE board_jobs SET featured_refunded_at=? WHERE id=?").bind(at(-1), refunded.id).run();
  assert.equal((await sendDueFeaturedEndedEmails(db, async () => {}, { secret: "s", postalAddress: "" })).status, "not-configured");
  const flaky = await featuredListing({ email: "flaky@example.com", endsIn: -0.5, closesIn: 20 });
  const failed = await sendDueFeaturedEndedEmails(db, async () => { throw new Error("down"); }, options);
  assert.equal(failed.failed, 1);
  assert.equal(await endedFor(flaky.id), null);
  const sent: Sent[] = [];
  assert.equal((await sendDueFeaturedEndedEmails(db, async m => { sent.push(m); }, options)).sent, 1);
  assert.deepEqual(sent.map(m => m.to), ["flaky@example.com"]);
});

test("email-apply listings show applications; a quiet run gets a plain subject", () => {
  const email = featuredEndedEmail({ jobId: "j1", title: "UGC creators", featuredFrom: "2026-12-04T22:27:36.707Z", featuredUntil: "2026-12-18T22:27:36.707Z",
    results: { impressions: 0, opens: 0, applySessions: 0, outboundClicks: 0, applications: 0 }, emailApply: true,
    offer: { cents: 12400, keepsPrice: false, keepUntil: "2026-12-25T22:27:36.707Z" }, listing: { state: "open" }, ownLift: null, origin: "https://ugc.community", optOutUrl: "https://ugc.community/x", postalAddress: "1 Test St" });
  assert.match(email.subject, /Your featured run for “UGC creators” has ended/);
  assert.match(email.text, /featured for 14 days, December 4 to December 18/);
  assert.match(email.html, /Applications sent/);
  assert.doesNotMatch(email.html, /application page/);
  assert.match(email.html, /\$124<\/strong>\./);
});

test("a feature ending the day its listing closes sends one email at each step, not three on the last day", async () => {
  const { sendDueRenewalEmails } = await import("./renewal-email");
  const { sendDueClosingEmails } = await import("./closing-email");
  await clearOthers();
  // The first paid listing's shape: featured for 14 days, closing 90 minutes after the feature ends.
  const { id } = await featuredListing({ email: "sameday@example.com", endsIn: 1.5, closesIn: 1.5 + 1.5 / 24 });
  await startedBefore(id);
  const end = Date.parse((await db.prepare("SELECT featured_until FROM board_jobs WHERE id=?").bind(id).first<{ featured_until: string }>())!.featured_until);
  const mine = (sent: Sent[]) => sent.filter(m => m.to === "sameday@example.com");

  // Two days out: the renewal reminder also gives the closing date, and takes the place of the "closes soon" reminder.
  const before: Sent[] = [];
  await sendDueRenewalEmails(db, async m => { before.push(m); }, options);
  await sendDueClosingEmails(db, async m => { before.push(m); }, options);
  assert.equal(mine(before).length, 1);
  assert.match(mine(before)[0].html, /Your listing also closes/);
  assert.match(mine(before)[0].html, /email you once more when the featured spot ends/);
  assert.doesNotMatch(mine(before)[0].html, /drops back among the other listings/);

  // Minutes after the feature ends (the cron sends these in this order): one email with the closing date and the free extension.
  const after: Sent[] = [], later = new Date(end + 5 * 60_000);
  await sendDueFeaturedEndedEmails(db, async m => { after.push(m); }, options, later);
  await sendDueClosingEmails(db, async m => { after.push(m); }, options, later);
  assert.equal(mine(after).length, 1, "no separate closing reminder");
  assert.match(mine(after)[0].html, /until it closes/);
  assert.match(mine(after)[0].html, /Extend my listing/);
  assert.match(mine(after)[0].html, /utm_content=extend#listing-actions/);
  assert.match(mine(after)[0].html, /Feature it again/);
  assert.match(mine(after)[0].html, /keeps it open at least as long/);
});

test("a featured listing that closes well before its feature ends still gets the usual closing reminder", async () => {
  const { sendDueRenewalEmails } = await import("./renewal-email");
  const { sendDueClosingEmails } = await import("./closing-email");
  await clearOthers();
  const early = await featuredListing({ email: "early-close@example.com", endsIn: 8, closesIn: 1 });
  await startedBefore(early.id); // live for 6 days, so it isn't a brand-new listing
  const late = await featuredListing({ email: "late-close@example.com", endsIn: 1.5, closesIn: 10 });
  const sent: Sent[] = [];
  await sendDueClosingEmails(db, async m => { sent.push(m); }, options);
  assert.deepEqual(sent.filter(m => m.to.endsWith("-close@example.com")).map(m => m.to), ["early-close@example.com"]);
  // Closing long after the feature ends: the renewal reminder says nothing about closing, and the closing reminder comes later on its own.
  await sendDueRenewalEmails(db, async m => { sent.push(m); }, options);
  const renewal = sent.find(m => m.to === "late-close@example.com");
  assert.ok(renewal);
  assert.doesNotMatch(renewal.html, /also closes/);
  assert.equal((await db.prepare("SELECT closing_email_for FROM board_jobs WHERE id=?").bind(late.id).first<{ closing_email_for: string | null }>())?.closing_email_for, null);
});
