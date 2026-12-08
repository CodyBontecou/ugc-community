import type { D1Database } from "@/cloudflare-env";
import type { CheckoutSession } from "./featured";
import { BOOST_INCLUDED } from "./boost-terms";
import { activateUpgrades } from "./upgrades";
export * from "./boost-terms";

/**
 * Records the add-ons a paid Boost includes, once recordFeaturedPayment has kept its featured part (not refunded, not
 * a duplicate). Each add-on gets a board_job_upgrades row keyed `<checkout>:<kind>` (idempotent for webhook retries)
 * with no payment intent, so the add-on refund sweep never refunds it on its own: the Boost's single payment is
 * refunded as the featured payment, and markFeaturedRefunded ends these rows with it. Like any add-on, the windows
 * start when the listing is published.
 */
export async function recordBoostExtras(db: D1Database, session: CheckoutSession, jobId: string, now = new Date().toISOString()) {
  if (session.metadata?.boost !== "1") return false;
  const job = await db.prepare("SELECT featured_checkout_id, featured_refunded_at FROM board_jobs WHERE id=?").bind(jobId)
    .first<{ featured_checkout_id: string | null; featured_refunded_at: string | null }>();
  if (!job || job.featured_checkout_id !== session.id || job.featured_refunded_at) return false;
  await db.batch((Object.keys(BOOST_INCLUDED) as (keyof typeof BOOST_INCLUDED)[]).map(kind =>
    db.prepare(`INSERT OR IGNORE INTO board_job_upgrades (id, job_id, kind, amount_cents, checkout_id, payment_intent, paid_at) VALUES (?, ?, ?, ?, ?, NULL, ?)`)
      .bind(crypto.randomUUID(), jobId, kind, BOOST_INCLUDED[kind], `${session.id}:${kind}`, now)));
  await activateUpgrades(db, jobId, now);
  return true;
}
