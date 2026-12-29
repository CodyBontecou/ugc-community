import type { D1Database } from "@/cloudflare-env";

// Paid "featured listing" upgrade. Posting stays free; a brand can pay once to
// pin its listing above the rest of the feed for FEATURED_DAYS after it
// is published. Featured listings rank by payment time, newest first. Listings are still reviewed first, and a listing an admin
// rejects is refunded automatically (the review agent can only flag it).
import { FEATURED_CURRENCY, FEATURED_DAYS, FEATURED_SPOTS, FEATURED_KIND, RENEW_KEEP_PRICE_DAYS, featuredPriceCents, featuredSpotPrices, featuredUntil, spotsLeft } from "./featured-terms";
export * from "./featured-terms";

// Spots held now (a listing can hold several): live features plus paid listings still in review: live features plus paid listings still in review.
const HOLDING_SPOT = `featured_paid_at IS NOT NULL AND featured_refunded_at IS NULL
    AND (featured_until>?1 OR (featured_until IS NULL AND status='pending_review'))`;
async function heldSpots(db: D1Database, now: string) {
  // First features on board_jobs, plus extra spots bought later (board_featured_spots), each live until its own end.
  const row = await db.prepare(`SELECT
      (SELECT COALESCE(SUM(MAX(1, featured_spots)), 0) FROM board_jobs WHERE ${HOLDING_SPOT})
        + (SELECT COALESCE(SUM(spots), 0) FROM board_featured_spots WHERE refunded_at IS NULL AND until>?2) AS n,
      MAX((SELECT COALESCE(MAX(featured_amount_cents / MAX(1, featured_spots)), 0) FROM board_jobs WHERE ${HOLDING_SPOT}),
        (SELECT COALESCE(MAX(amount_cents / spots), 0) FROM board_featured_spots WHERE refunded_at IS NULL AND until>?2)) AS highest`)
    .bind(now, now).first<{ n: number; highest: number }>();
  return { activeFeatured: row?.n || 0, highestHeldCents: row?.highest || 0 };
}
export async function activeFeaturedCount(db: D1Database, now = new Date().toISOString()) {
  return (await heldSpots(db, now)).activeFeatured;
}
/** The ladder price of the next spot, raised to the most any held spot cost. */
export async function currentFeaturedPrice(db: D1Database, now = new Date().toISOString()) {
  const { activeFeatured, highestHeldCents } = await heldSpots(db, now);
  return { cents: featuredPriceCents(activeFeatured, highestHeldCents), activeFeatured };
}
/** What `count` spots cost right now, each at its own ladder step. */
export async function featuredQuote(db: D1Database, count: number, now = new Date().toISOString()) {
  const { activeFeatured, highestHeldCents } = await heldSpots(db, now);
  return { ...featuredSpotPrices(activeFeatured, count, highestHeldCents), activeFeatured };
}

export interface FeaturableJob {
  id: string; title: string; company: string; status: string; submitter_user_id: string | null;
  closing_at: string | null; featured_paid_at: string | null; featured_refunded_at: string | null; featured_until?: string | null;
  application_email?: string | null; submitter_email?: string | null;
}
export class FeatureUnavailable extends Error {}

/**
 * Returns the job when its owner may buy the upgrade, otherwise throws FeatureUnavailable. `add` bought extra rail spots (no longer sold since 2026-12-09; the webhook still settles checkouts opened before)
 * for a listing that is already featured and live; each purchase runs its own FEATURED_DAYS.
 */
export async function featurableJob(db: D1Database, jobId: string, userId: string, now = new Date().toISOString(), mode: FeatureMode = "feature") {
  const job = await db.prepare(`SELECT id, title, company, status, submitter_user_id, closing_at, featured_paid_at, featured_refunded_at, featured_until,
      application_email, submitter_email FROM board_jobs WHERE id=? AND edit_of IS NULL`).bind(jobId).first<FeaturableJob>();
  if (!job || job.submitter_user_id !== userId) throw new FeatureUnavailable("Listing not found");
  if (job.featured_refunded_at) throw new FeatureUnavailable("This listing can no longer be featured");
  if (job.closing_at && job.closing_at <= now) throw new FeatureUnavailable("This listing has closed");
  if (mode === "add") {
    if (!canAddSpots(job, now)) throw new FeatureUnavailable(job.featured_paid_at && job.status === "pending_review"
      ? "Extra spots can be added once the listing is live" : "Only a live featured listing can add spots");
    return job;
  }
  if (job.featured_paid_at) throw new FeatureUnavailable("This listing is already featured");
  if (!["pending_review", "published"].includes(job.status)) throw new FeatureUnavailable("Only listings that are awaiting review or published can be featured");
  return job;
}
export type FeatureMode = "feature" | "add" | "renew";
/** Extra spots go to a published listing whose feature is running (paid, not refunded, window not over). */
export function canAddSpots(job: Pick<FeaturableJob, "status" | "closing_at" | "featured_paid_at" | "featured_refunded_at" | "featured_until">, now = new Date().toISOString()) {
  return job.status === "published" && Boolean(job.featured_paid_at) && !job.featured_refunded_at
    && Boolean(job.featured_until && job.featured_until > now) && !(job.closing_at && job.closing_at <= now);
}

// --- Renewals: another FEATURED_DAYS for a listing that was featured (board_featured_renewals, migration 0041). ---
const DAY = 86400_000;
export interface RenewableJob extends FeaturableJob { featured_until: string | null; featured_amount_cents: number | null; featured_spots: number | null }

/** Returns the job when its owner may renew its feature: a published, open listing that was featured and not refunded. */
export async function renewableJob(db: D1Database, jobId: string, userId: string, now = new Date().toISOString()) {
  const job = await db.prepare(`SELECT id, title, company, status, submitter_user_id, closing_at, featured_paid_at, featured_refunded_at, featured_until,
      featured_amount_cents, featured_spots, application_email, submitter_email FROM board_jobs WHERE id=?`).bind(jobId).first<RenewableJob>();
  if (!job || job.submitter_user_id !== userId) throw new FeatureUnavailable("Listing not found");
  if (!job.featured_paid_at) throw new FeatureUnavailable("This listing hasn't been featured yet");
  if (job.featured_refunded_at) throw new FeatureUnavailable("This listing can no longer be featured");
  if (job.status !== "published") throw new FeatureUnavailable("Only a live listing can renew its feature");
  if (job.closing_at && job.closing_at <= now) throw new FeatureUnavailable("This listing has closed");
  if (!job.featured_until) throw new FeatureUnavailable("Its feature starts when the listing is approved");
  return job;
}

/**
 * What renewing costs. A feature that is running, or ended less than RENEW_KEEP_PRICE_DAYS ago, keeps what the listing
 * last paid per spot (its latest renewal, else its first feature); after that it's today's ladder price. A running
 * feature already holds its spot; an ended one needs a free spot.
 */
export async function renewalQuote(db: D1Database, job: Pick<RenewableJob, "id" | "featured_until" | "featured_amount_cents" | "featured_spots">, now = new Date().toISOString()) {
  const [{ activeFeatured, highestHeldCents }, last] = await Promise.all([heldSpots(db, now),
    db.prepare("SELECT amount_cents FROM board_featured_renewals WHERE job_id=? AND refunded_at IS NULL AND amount_cents>0 ORDER BY paid_at DESC LIMIT 1").bind(job.id).first<{ amount_cents: number }>()]);
  const holding = Boolean(job.featured_until && job.featured_until > now);
  const lastCents = Number(last?.amount_cents || 0) || Math.floor(Number(job.featured_amount_cents || 0) / Math.max(1, Number(job.featured_spots || 1)));
  const keepsPrice = Boolean(job.featured_until && Date.parse(job.featured_until) + RENEW_KEEP_PRICE_DAYS * DAY > Date.parse(now)) && lastCents > 0;
  return { cents: keepsPrice ? lastCents : featuredPriceCents(activeFeatured, highestHeldCents), keepsPrice, holding, spotFree: holding || spotsLeft(activeFeatured) > 0 };
}

// --- Quick apply on Featured (owner decision 2026-12-21, after a featured brand couldn't count its applications). ---
/**
 * The inbox a link-only listing can switch to when it's featured or renewed: the poster's account email. Null when the
 * listing already takes quick-apply applications (or has no poster email). The offer is ticked by default.
 */
export function inboxOffer(job: Pick<FeaturableJob, "application_email" | "submitter_email">) {
  return !job.application_email && job.submitter_email ? job.submitter_email : null;
}
/**
 * Paid with the inbox switch on: applications now go to the poster's account email (quick apply). The brand's own
 * page stays on the listing as the second way to apply. Never replaces an inbox the brand already set.
 */
export async function switchToQuickApply(db: D1Database, jobId: string) {
  await db.prepare("UPDATE board_jobs SET application_email=submitter_email WHERE id=? AND application_email IS NULL AND submitter_email IS NOT NULL").bind(jobId).run();
}

export type StripeFetch = typeof fetch;
/** A form-encoded POST to the Stripe API. Shared with lib/job-board/upgrades.ts. */
export async function stripe<T>(secretKey: string, path: string, params: URLSearchParams, options: { idempotencyKey?: string; fetcher?: StripeFetch } = {}) {
  const response = await (options.fetcher || fetch)(`https://api.stripe.com/v1/${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${secretKey}`, "Content-Type": "application/x-www-form-urlencoded",
      ...(options.idempotencyKey ? { "Idempotency-Key": options.idempotencyKey } : {}),
    },
    body: params,
  });
  const body = await response.json() as T & { error?: { message?: string } };
  if (!response.ok) throw new Error(`Stripe ${path} failed: ${body.error?.message || response.status}`);
  return body;
}

/**
 * `boost` sells the Boost bundle (lib/job-board/boost-terms.ts): `priceCents` is then the whole bundle and `featuredCents`
 * the featured part of it, which is what the listing records as its featured price (the ladder floor reads it).
 */
export async function createFeaturedCheckout(secretKey: string, input: { job: FeaturableJob; email: string; origin: string; priceCents: number; spots?: number; mode?: FeatureMode; boost?: boolean; featuredCents?: number; inbox?: boolean; returnTo?: "post-job" }, fetcher?: StripeFetch) {
  const { job, origin, priceCents } = input, spots = Math.max(1, Math.floor(input.spots || 1)), add = input.mode === "add", renew = input.mode === "renew";
  // Only a link-only listing switches; the flag is a yes/no, the address is read from the listing when it's paid.
  const inbox = Boolean(input.inbox) && !add && Boolean(inboxOffer(job));
  const boost = Boolean(input.boost) && !add && !renew;
  // Paid from the job form: back to its "in the review queue" screen (lib/job-board/posted-listing.ts).
  const back = input.returnTo === "post-job" ? `/post-job?posted=${encodeURIComponent(job.id)}&` : "/dashboard/postings?";
  const params = new URLSearchParams({
    mode: "payment",
    client_reference_id: job.id,
    customer_email: input.email,
    "metadata[kind]": FEATURED_KIND,
    "metadata[job_id]": job.id,
    "metadata[price_cents]": String(priceCents),
    "metadata[spots]": String(spots),
    ...(add ? { "metadata[mode]": "add" } : renew ? { "metadata[mode]": "renew" } : {}),
    ...(boost ? { "metadata[boost]": "1", "metadata[featured_cents]": String(input.featuredCents ?? priceCents) } : {}),
    ...(inbox ? { "metadata[inbox]": "1" } : {}),
    "payment_intent_data[metadata][kind]": FEATURED_KIND,
    "payment_intent_data[metadata][job_id]": job.id,
    "line_items[0][quantity]": "1",
    "line_items[0][price_data][currency]": FEATURED_CURRENCY,
    "line_items[0][price_data][unit_amount]": String(priceCents),
    "line_items[0][price_data][product_data][name]": boost ? `Boost: featured${spots > 1 ? ` (${spots} spots)` : ""} ${FEATURED_DAYS} days, highlight and auto-bump 30 days`
      : renew ? `Featured listing renewal (${FEATURED_DAYS} more days)`
      : add ? `${spots} more featured ${spots === 1 ? "spot" : "spots"} (${FEATURED_DAYS} days)`
      : spots > 1 ? `Featured listing, ${spots} spots (${FEATURED_DAYS} days)` : `Featured listing (${FEATURED_DAYS} days)`,
    "line_items[0][price_data][product_data][description]": `${job.title} at ${job.company}`.slice(0, 500),
    success_url: `${origin}${back}featured=${add ? "added" : renew ? "renewed" : boost ? "boost" : "success"}`,
    cancel_url: `${origin}${back}featured=cancelled`,
  });
  // Double clicks reuse the same session; a price change opens a new one at the new price. Stripe refuses a key reused
  // with other parameters, so the return page is part of it.
  const session = await stripe<{ id: string; url: string }>(secretKey, "checkout/sessions", params,
    { idempotencyKey: `featured-checkout-${job.id}-${priceCents}-${spots}${add ? "-add" : ""}${renew ? "-renew" : ""}${boost ? "-boost" : ""}${inbox ? "-inbox" : ""}${input.returnTo ? `-${input.returnTo}` : ""}-${Math.floor(Date.now() / 3600_000)}`, fetcher });
  return session;
}

export async function refundFeatured(secretKey: string, paymentIntent: string, jobId: string, fetcher?: StripeFetch) {
  return stripe<{ id: string; status: string }>(secretKey, "refunds", new URLSearchParams({ payment_intent: paymentIntent, "metadata[job_id]": jobId }),
    { idempotencyKey: `featured-refund-${paymentIntent}`, fetcher });
}

const hex = (bytes: ArrayBuffer) => [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, "0")).join("");
function constantTimeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
/** Verifies a Stripe-Signature header (v1 scheme) against the raw request body. */
export async function verifyStripeSignature(payload: string, header: string | null, secret: string, nowSeconds = Math.floor(Date.now() / 1000), toleranceSeconds = 300) {
  if (!header || !secret) return false;
  const parts = header.split(",").map(part => part.split("=") as [string, string]);
  const timestamp = Number(parts.find(([key]) => key === "t")?.[1]);
  const signatures = parts.filter(([key]) => key === "v1").map(([, value]) => value);
  if (!Number.isFinite(timestamp) || !signatures.length || Math.abs(nowSeconds - timestamp) > toleranceSeconds) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const expected = hex(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${timestamp}.${payload}`)));
  return signatures.some(signature => constantTimeEqual(signature, expected));
}

export interface CheckoutSession {
  id: string; payment_status?: string; payment_intent?: string | null; client_reference_id?: string | null;
  metadata?: Record<string, string> | null; amount_total?: number | null; currency?: string | null;
}
/**
 * Records a completed payment. Idempotent: Stripe retries webhooks, and only
 * the first delivery changes the row. Returns whether the payment must be
 * refunded because the listing can no longer be featured.
 */
export async function recordFeaturedPayment(db: D1Database, session: CheckoutSession, now = new Date().toISOString()) {
  const jobId = session.metadata?.job_id || session.client_reference_id;
  if (session.metadata?.kind !== FEATURED_KIND || !jobId || session.payment_status !== "paid" || !session.payment_intent) return { handled: false as const };
  if (session.metadata?.mode === "add") return recordAddedSpots(db, session, jobId, now);
  if (session.metadata?.mode === "renew") return recordRenewal(db, session, jobId, now);
  // The feature window starts at publication, so a listing still in review
  // keeps its full 14 days. Payment does not bump updated_at, so an admin
  // review that is open at the same time is not invalidated.
  // Older checkouts carry no spot count: they bought one.
  const spots = Math.max(1, Math.min(FEATURED_SPOTS, Math.floor(Number(session.metadata?.spots)) || 1));
  // A Boost records only its featured part here; its add-ons are recorded by recordBoostExtras (lib/job-board/boost.ts).
  const featuredCents = session.metadata?.boost === "1" && Number(session.metadata.featured_cents) > 0 ? Math.floor(Number(session.metadata.featured_cents)) : session.amount_total ?? null;
  await db.prepare(`UPDATE board_jobs SET featured_paid_at=?, featured_checkout_id=?, featured_payment_intent=?, featured_amount_cents=?, featured_spots=?,
      featured_until=CASE WHEN status='published' THEN ? ELSE NULL END
    WHERE id=? AND featured_paid_at IS NULL`)
    .bind(now, session.id, session.payment_intent, featuredCents, spots, featuredUntil(now), jobId).run();
  const job = await db.prepare("SELECT status, closing_at, featured_checkout_id, featured_payment_intent, featured_refunded_at FROM board_jobs WHERE id=?")
    .bind(jobId).first<{ status: string; closing_at: string | null; featured_checkout_id: string | null; featured_payment_intent: string | null; featured_refunded_at: string | null }>();
  if (!job) return { handled: true as const, jobId, refund: session.payment_intent };
  // A second payment for an already featured listing (two tabs) is refunded.
  if (job.featured_checkout_id !== session.id) return { handled: true as const, jobId, refund: session.payment_intent, duplicate: true };
  const unavailable = !["pending_review", "published"].includes(job.status) || Boolean(job.closing_at && job.closing_at <= now);
  if (!unavailable && session.metadata?.inbox === "1") await switchToQuickApply(db, jobId);
  return { handled: true as const, jobId, refund: unavailable && !job.featured_refunded_at ? job.featured_payment_intent : null };
}

/**
 * Extra spots for a featured listing: one row per checkout (Stripe retries are no-ops), live FEATURED_DAYS from payment.
 * Refunded when the listing can't use them any more (closed, unpublished or its feature refunded meanwhile).
 */
async function recordAddedSpots(db: D1Database, session: CheckoutSession, jobId: string, now: string) {
  const spots = Math.max(1, Math.min(FEATURED_SPOTS, Math.floor(Number(session.metadata?.spots)) || 1));
  await db.prepare(`INSERT OR IGNORE INTO board_featured_spots (checkout_id, job_id, spots, amount_cents, payment_intent, paid_at, until)
    SELECT ?1, id, ?2, ?3, ?4, ?5, ?6 FROM board_jobs WHERE id=?7`)
    .bind(session.id, spots, session.amount_total ?? null, session.payment_intent, now, featuredUntil(now), jobId).run();
  const job = await db.prepare("SELECT status, closing_at, featured_paid_at, featured_refunded_at, featured_until FROM board_jobs WHERE id=?")
    .bind(jobId).first<{ status: string; closing_at: string | null; featured_paid_at: string | null; featured_refunded_at: string | null; featured_until: string | null }>();
  const row = await db.prepare("SELECT refunded_at FROM board_featured_spots WHERE checkout_id=?").bind(session.id).first<{ refunded_at: string | null }>();
  // The listing went away between checkout and payment: give the money back. The spot row is closed only after Stripe refunds.
  const usable = job && canAddSpots(job, now);
  return { handled: true as const, jobId, refund: !usable && !row?.refunded_at ? session.payment_intent ?? null : null, added: session.id, duplicate: false };
}
/**
 * A paid renewal: one row per checkout (Stripe retries are no-ops), FEATURED_DAYS from where the feature ended, or from
 * payment if it had already ended. It moves featured_until to its end and keeps the listing open at least that long.
 * The window is stored on the first delivery, so a retry applies the same one. A listing that can't use it any more
 * (closed, unpublished or refunded meanwhile) isn't extended and the payment is refunded.
 */
async function recordRenewal(db: D1Database, session: CheckoutSession, jobId: string, now: string) {
  const current = await db.prepare("SELECT featured_until FROM board_jobs WHERE id=?").bind(jobId).first<{ featured_until: string | null }>();
  const previous = current?.featured_until ?? null, starts = previous && previous > now ? previous : now;
  await db.prepare(`INSERT OR IGNORE INTO board_featured_renewals (checkout_id, job_id, amount_cents, payment_intent, paid_at, previous_until, starts_at, until)
    SELECT ?1, id, ?2, ?3, ?4, ?5, ?6, ?7 FROM board_jobs WHERE id=?8`)
    .bind(session.id, session.amount_total ?? null, session.payment_intent, now, previous, starts, featuredUntil(starts), jobId).run();
  const renewal = await db.prepare("SELECT until, refunded_at FROM board_featured_renewals WHERE checkout_id=?").bind(session.id).first<{ until: string; refunded_at: string | null }>();
  const job = await db.prepare("SELECT status, closing_at, featured_paid_at, featured_refunded_at, featured_until FROM board_jobs WHERE id=?")
    .bind(jobId).first<{ status: string; closing_at: string | null; featured_paid_at: string | null; featured_refunded_at: string | null; featured_until: string | null }>();
  const usable = Boolean(job && renewal && job.status === "published" && job.featured_paid_at && !job.featured_refunded_at && job.featured_until
    && !(job.closing_at && job.closing_at <= now));
  if (usable && renewal && !renewal.refunded_at) {
    // Guarded on featured_until, so a retry or an older renewal never moves the end backwards.
    await db.prepare(`UPDATE board_jobs SET featured_until=?1,
        closing_at=CASE WHEN closing_at IS NOT NULL AND closing_at<?1 THEN ?1 ELSE closing_at END
      WHERE id=?2 AND status='published' AND featured_until IS NOT NULL AND featured_until<?1`).bind(renewal.until, jobId).run();
  }
  const extended = Boolean(job?.featured_until && renewal && job.featured_until >= renewal.until);
  if ((usable || extended) && session.metadata?.inbox === "1") await switchToQuickApply(db, jobId);
  return { handled: true as const, jobId, refund: !usable && !extended && renewal && !renewal.refunded_at ? session.payment_intent ?? null : null, renewed: session.id, duplicate: false };
}
export async function markRenewalRefunded(db: D1Database, checkoutId: string, now = new Date().toISOString()) {
  await db.prepare("UPDATE board_featured_renewals SET refunded_at=? WHERE checkout_id=? AND refunded_at IS NULL").bind(now, checkoutId).run();
}

export async function markAddedSpotsRefunded(db: D1Database, checkoutId: string, now = new Date().toISOString()) {
  await db.prepare("UPDATE board_featured_spots SET refunded_at=? WHERE checkout_id=? AND refunded_at IS NULL").bind(now, checkoutId).run();
}

export async function markFeaturedRefunded(db: D1Database, jobId: string, now = new Date().toISOString()) {
  await db.batch([
    db.prepare("UPDATE board_jobs SET featured_refunded_at=?, featured_until=NULL WHERE id=? AND featured_paid_at IS NOT NULL AND featured_refunded_at IS NULL")
      .bind(now, jobId),
    // A Boost's add-ons were paid by the same payment (they carry no payment intent of their own): they end with it.
    db.prepare(`UPDATE board_job_upgrades SET refunded_at=?1 WHERE job_id=?2 AND payment_intent IS NULL AND refunded_at IS NULL
      AND checkout_id LIKE (SELECT featured_checkout_id FROM board_jobs WHERE id=?2) || ':%'`).bind(now, jobId),
    db.prepare(`UPDATE board_jobs SET
        highlight_until=(SELECT MAX(ends_at) FROM board_job_upgrades WHERE job_id=?1 AND kind='highlight' AND refunded_at IS NULL AND refund_due_at IS NULL),
        bump_until=(SELECT MAX(ends_at) FROM board_job_upgrades WHERE job_id=?1 AND kind='bump' AND refunded_at IS NULL AND refund_due_at IS NULL)
      WHERE id=?1`).bind(jobId),
  ]);
}

/**
 * Refunds every paid listing not refunded yet that was rejected, or that closed or expired before it was ever
 * published (so its feature window never started). Safe to rerun: refunds are idempotent per payment.
 */
export async function refundRejectedFeatured(db: D1Database, secretKey: string, fetcher?: StripeFetch, jobId?: string, now = new Date().toISOString()) {
  const rows = await db.prepare(`SELECT id, featured_payment_intent FROM board_jobs
    WHERE featured_paid_at IS NOT NULL AND featured_refunded_at IS NULL AND featured_payment_intent IS NOT NULL AND (?1 IS NULL OR id=?1)
      AND (status='rejected' OR (published_at IS NULL AND (status NOT IN ('pending_review', 'published') OR (closing_at IS NOT NULL AND closing_at<=?2))))
    LIMIT 20`)
    .bind(jobId ?? null, now).all<{ id: string; featured_payment_intent: string }>();
  const refunded: string[] = [];
  for (const row of rows.results) {
    await refundFeatured(secretKey, row.featured_payment_intent, row.id, fetcher);
    await markFeaturedRefunded(db, row.id);
    refunded.push(row.id);
  }
  return refunded;
}
