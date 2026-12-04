// Client-safe terms of the featured-listing upgrade, shared by UI and server.
export const FEATURED_PRICE_CENTS = 9900;
export const FEATURED_CURRENCY = "usd";
export const FEATURED_DAYS = 14;
export const FEATURED_PRICE_LABEL = `$${FEATURED_PRICE_CENTS / 100}`;
export const FEATURED_KIND = "featured_listing";

export function featuredUntil(from: string | number) {
  return new Date(new Date(from).getTime() + FEATURED_DAYS * 86400_000).toISOString();
}
export function isFeatured(job: { featured_until?: string | null }, now = new Date().toISOString()) {
  return Boolean(job.featured_until && job.featured_until > now);
}
