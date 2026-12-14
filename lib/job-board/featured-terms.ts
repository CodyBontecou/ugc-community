// Client-safe terms of the featured-listing upgrade, shared by UI and server.
//
// Dynamic pricing, like Remote OK: the price climbs with demand. Each listing
// currently featured (or paid and waiting for review) adds a step, up to a cap.
// The price never drops below the most any listing holding a spot paid: the
// newest payment ranks first, so a later buyer can't outrank a brand that paid
// more for less. A checkout locks the price it was opened at.
export const FEATURED_BASE_CENTS = 9900;
export const FEATURED_STEP_CENTS = 2500;
export const FEATURED_MAX_CENTS = 29900;
export const FEATURED_CURRENCY = "usd";
export const FEATURED_DAYS = 14;
export const FEATURED_KIND = "featured_listing";
/** Featured spots in the rotation (owner decision 2026-12-07: 10, down from TrustMRR's 20). Checkout closes when all are held. */
export const FEATURED_SPOTS = 10;
/**
 * Renewing a feature (another FEATURED_DAYS, from where the running one ends): a listing renewed while featured, or
 * within this many days after its feature ended, keeps the price it paid per spot; later renewals pay today's price.
 */
export const RENEW_KEEP_PRICE_DAYS = 7;
export const spotsLeft = (held: number) => Math.max(0, FEATURED_SPOTS - Math.max(0, Math.floor(held)));

export function featuredPriceCents(activeFeatured: number, highestHeldCents = 0) {
  const ladder = Math.min(FEATURED_MAX_CENTS, FEATURED_BASE_CENTS + FEATURED_STEP_CENTS * Math.max(0, Math.floor(activeFeatured)));
  return Math.max(ladder, Math.floor(Number(highestHeldCents) || 0));
}
/**
 * The price of `count` more spots bought together: each one is priced at the step it takes on the ladder, so buying
 * three at once costs the same as three brands buying one after another. Returns each spot's price and the total.
 */
export function featuredSpotPrices(activeFeatured: number, count: number, highestHeldCents = 0) {
  const n = Math.max(1, Math.floor(count) || 1), held = Math.max(0, Math.floor(activeFeatured));
  const each = Array.from({ length: n }, (_, k) => featuredPriceCents(held + k, highestHeldCents));
  return { each, total: each.reduce((sum, cents) => sum + cents, 0) };
}
/** How many spots one checkout may buy: at least one, at most the spots left. */
export const clampSpots = (count: unknown, left: number) => Math.max(1, Math.min(Math.max(1, left), Math.floor(Number(count)) || 1));
export function priceLabel(cents: number) {
  return `$${cents % 100 ? (cents / 100).toFixed(2) : cents / 100}`;
}
export const FEATURED_FROM_LABEL = priceLabel(FEATURED_BASE_CENTS);

export function featuredUntil(from: string | number) {
  return new Date(new Date(from).getTime() + FEATURED_DAYS * 86400_000).toISOString();
}
export function isFeatured(job: { featured_until?: string | null }, now = new Date().toISOString()) {
  return Boolean(job.featured_until && job.featured_until > now);
}
