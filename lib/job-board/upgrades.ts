import type { D1Database } from "@/cloudflare-env";
import { stripe, type CheckoutSession, type StripeFetch } from "./featured";
import { FEATURED_CURRENCY } from "./featured-terms";
import { UPGRADE_KIND, UPGRADES, isUpgradeKind, type UpgradeKind } from "./upgrade-terms";
export * from "./upgrade-terms";

// Paid add-ons besides "featured": a highlighted row and auto-bump. Each is a one-off Stripe payment recorded in
// board_job_upgrades. Its window starts when the listing is published (or at payment if it already is), and
// board_jobs.highlight_until / bump_until mirror the active windows so the feed never joins the payments table.
// A listing an admin rejects is refunded by the same cron sweep as featured listings.

const DAY = 86400_000;
const plus = (from: string, days: number) => new Date(Date.parse(from) + days * DAY).toISOString();

export class UpgradeUnavailable extends Error {}
export interface UpgradeableJob { id: string; title: string; company: string; status: string; submitter_user_id: string | null; closing_at: string | null }

/** Returns the job when its owner may buy this add-on now, otherwise throws UpgradeUnavailable. */
export async function upgradeableJob(db: D1Database, jobId: string, userId: string, kind: UpgradeKind, now = new Date().toISOString()) {
  const job = await db.prepare("SELECT id, title, company, status, submitter_user_id, closing_at FROM board_jobs WHERE id=?").bind(jobId).first<UpgradeableJob>();
  if (!job || job.submitter_user_id !== userId) throw new UpgradeUnavailable("Listing not found");
  if (!["pending_review", "published"].includes(job.status)) throw new UpgradeUnavailable("Only listings that are awaiting review or published can be upgraded");
  if (job.closing_at && job.closing_at <= now) throw new UpgradeUnavailable("This listing has closed");
  const held = await db.prepare("SELECT id FROM board_job_upgrades WHERE job_id=? AND kind=? AND refunded_at IS NULL AND (ends_at IS NULL OR ends_at>?)")
    .bind(jobId, kind, now).first();
  if (held) throw new UpgradeUnavailable(`This listing already has ${UPGRADES[kind].name.toLowerCase()}`);
  return job;
}

export async function createUpgradeCheckout(secretKey: string, input: { job: UpgradeableJob; kind: UpgradeKind; email: string; origin: string }, fetcher?: StripeFetch) {
  const { job, kind, origin } = input, terms = UPGRADES[kind];
  const params = new URLSearchParams({
    mode: "payment",
    client_reference_id: job.id,
    customer_email: input.email,
    "metadata[kind]": UPGRADE_KIND,
    "metadata[upgrade]": kind,
    "metadata[job_id]": job.id,
    "payment_intent_data[metadata][kind]": UPGRADE_KIND,
    "payment_intent_data[metadata][upgrade]": kind,
    "payment_intent_data[metadata][job_id]": job.id,
    "line_items[0][quantity]": "1",
    "line_items[0][price_data][currency]": FEATURED_CURRENCY,
    "line_items[0][price_data][unit_amount]": String(terms.cents),
    "line_items[0][price_data][product_data][name]": `${terms.name} (${terms.days} days)`,
    "line_items[0][price_data][product_data][description]": `${job.title} at ${job.company}`.slice(0, 500),
    success_url: `${origin}/dashboard/postings?upgrade=success`,
    cancel_url: `${origin}/dashboard/postings?upgrade=cancelled`,
  });
  return stripe<{ id: string; url: string }>(secretKey, "checkout/sessions", params,
    { idempotencyKey: `upgrade-checkout-${kind}-${job.id}-${Math.floor(Date.now() / 3600_000)}`, fetcher });
}

/** Mirrors the active windows onto board_jobs, which the feed reads. */
export async function syncUpgradeColumns(db: D1Database, jobId: string) {
  await db.prepare(`UPDATE board_jobs SET
      highlight_until=(SELECT MAX(ends_at) FROM board_job_upgrades WHERE job_id=?1 AND kind='highlight' AND refunded_at IS NULL),
      bump_until=(SELECT MAX(ends_at) FROM board_job_upgrades WHERE job_id=?1 AND kind='bump' AND refunded_at IS NULL)
    WHERE id=?1`).bind(jobId).run();
}

/** Starts the windows of paid add-ons waiting for publication. Called when a listing is published, and at payment. */
export async function activateUpgrades(db: D1Database, jobId: string, now = new Date().toISOString()) {
  const waiting = await db.prepare(`SELECT u.id, u.kind FROM board_job_upgrades u JOIN board_jobs j ON j.id=u.job_id
    WHERE u.job_id=? AND u.starts_at IS NULL AND u.refunded_at IS NULL AND j.status='published'`).bind(jobId).all<{ id: string; kind: string }>();
  if (!waiting.results.length) return;
  const starts = waiting.results.filter(row => isUpgradeKind(row.kind)).map(row =>
    db.prepare("UPDATE board_job_upgrades SET starts_at=?, ends_at=? WHERE id=? AND starts_at IS NULL").bind(now, plus(now, UPGRADES[row.kind as UpgradeKind].days), row.id));
  // A bump bought for a listing that is already live puts it back on top straight away.
  if (waiting.results.some(row => row.kind === "bump")) starts.push(db.prepare("UPDATE board_jobs SET bumped_at=? WHERE id=?").bind(now, jobId));
  await db.batch(starts);
  await syncUpgradeColumns(db, jobId);
}

/**
 * Records a completed add-on payment. Idempotent per checkout session (Stripe retries webhooks). Returns the payment
 * to refund when the listing can no longer use it, or already has the same add-on from another checkout.
 */
export async function recordUpgradePayment(db: D1Database, session: CheckoutSession, now = new Date().toISOString()) {
  const jobId = session.metadata?.job_id || session.client_reference_id, kind = session.metadata?.upgrade;
  if (session.metadata?.kind !== UPGRADE_KIND || !jobId || !isUpgradeKind(kind) || session.payment_status !== "paid" || !session.payment_intent) return { handled: false as const };
  const job = await db.prepare("SELECT status, closing_at FROM board_jobs WHERE id=?").bind(jobId).first<{ status: string; closing_at: string | null }>();
  const unavailable = !job || !["pending_review", "published"].includes(job.status) || Boolean(job.closing_at && job.closing_at <= now);
  const other = await db.prepare("SELECT id FROM board_job_upgrades WHERE job_id=? AND kind=? AND checkout_id<>? AND refunded_at IS NULL AND (ends_at IS NULL OR ends_at>?)")
    .bind(jobId, kind, session.id, now).first();
  const inserted = await db.prepare(`INSERT OR IGNORE INTO board_job_upgrades (id, job_id, kind, amount_cents, checkout_id, payment_intent, paid_at, refunded_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(crypto.randomUUID(), jobId, kind, session.amount_total ?? null, session.id, session.payment_intent, now, unavailable || other ? now : null).run();
  if (!inserted.meta.changes) return { handled: true as const, jobId, refund: null };
  if (unavailable || other) return { handled: true as const, jobId, refund: session.payment_intent };
  await activateUpgrades(db, jobId, now);
  return { handled: true as const, jobId, refund: null };
}

export async function refundUpgrade(secretKey: string, paymentIntent: string, jobId: string, fetcher?: StripeFetch) {
  return stripe<{ id: string; status: string }>(secretKey, "refunds", new URLSearchParams({ payment_intent: paymentIntent, "metadata[job_id]": jobId }),
    { idempotencyKey: `upgrade-refund-${paymentIntent}`, fetcher });
}

/** Refunds add-ons bought for listings an admin rejected. Safe to rerun: refunds are idempotent per payment. */
export async function refundRejectedUpgrades(db: D1Database, secretKey: string, fetcher?: StripeFetch, jobId?: string) {
  const rows = await db.prepare(`SELECT u.id, u.job_id, u.payment_intent FROM board_job_upgrades u JOIN board_jobs j ON j.id=u.job_id
    WHERE j.status='rejected' AND u.refunded_at IS NULL AND u.payment_intent IS NOT NULL AND (? IS NULL OR u.job_id=?) LIMIT 20`)
    .bind(jobId ?? null, jobId ?? null).all<{ id: string; job_id: string; payment_intent: string }>();
  for (const row of rows.results) {
    await refundUpgrade(secretKey, row.payment_intent, row.job_id, fetcher);
    await db.prepare("UPDATE board_job_upgrades SET refunded_at=? WHERE id=? AND refunded_at IS NULL").bind(new Date().toISOString(), row.id).run();
    await syncUpgradeColumns(db, row.job_id);
  }
  return rows.results.map(row => row.id);
}

/** Puts auto-bumped listings back on top once their last bump is a week old. Run from the cron. */
export async function runAutoBumps(db: D1Database, now = new Date().toISOString()) {
  const due = new Date(Date.parse(now) - UPGRADES.bump.everyDays * DAY).toISOString();
  const result = await db.prepare(`UPDATE board_jobs SET bumped_at=? WHERE status='published' AND bump_until>? AND (closing_at IS NULL OR closing_at>?)
    AND COALESCE(bumped_at, published_at)<=?`).bind(now, now, now, due).run();
  return result.meta.changes || 0;
}

/** Paid add-ons on a poster's listings, for the postings dashboard. */
export async function listingUpgrades(db: D1Database, jobIds: string[]) {
  if (!jobIds.length) return new Map<string, { kind: UpgradeKind; startsAt: string | null; endsAt: string | null; refundedAt: string | null }[]>();
  const rows = await db.prepare(`SELECT job_id, kind, starts_at, ends_at, refunded_at FROM board_job_upgrades WHERE job_id IN (${jobIds.map(() => "?").join(",")}) ORDER BY paid_at DESC`)
    .bind(...jobIds).all<{ job_id: string; kind: string; starts_at: string | null; ends_at: string | null; refunded_at: string | null }>();
  const byJob = new Map<string, { kind: UpgradeKind; startsAt: string | null; endsAt: string | null; refundedAt: string | null }[]>();
  for (const row of rows.results) if (isUpgradeKind(row.kind)) byJob.set(row.job_id, [...(byJob.get(row.job_id) || []), { kind: row.kind, startsAt: row.starts_at, endsAt: row.ends_at, refundedAt: row.refunded_at }]);
  return byJob;
}
