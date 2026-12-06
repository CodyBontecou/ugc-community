import type { Metadata } from "next";

type ListingParams = Record<string, string | string[] | undefined> | URLSearchParams;

// Filtered, searched, or paginated job listings (/jobs?pay=cash, /?q=skincare,
// /jobs?page=2, /jobs?min=100, /jobs?sort=pay, /jobs?tag=tiktok) repeat the unfiltered page, and with few jobs they render an
// empty list that Google reports as a soft 404. Keep them out of the index but
// let crawlers follow their links; the canonical stays on the unfiltered page.
// Other parameters (utm_*, fbclid) don't change the page and are left alone.
export const LISTING_VARIANT_ROBOTS = "noindex,follow";
const LISTING_PARAMS = ["q", "pay", "page", "tag", "min", "sort"] as const;

export function isListingVariant(params: ListingParams) {
  const get = (key: string) => params instanceof URLSearchParams ? params.get(key) : params[key];
  return LISTING_PARAMS.some(key => {
    const value = get(key);
    return Array.isArray(value) ? value.some(Boolean) : Boolean(value?.trim());
  });
}

export function listingRobotsContent(params: ListingParams) {
  return isListingVariant(params) ? LISTING_VARIANT_ROBOTS : null;
}

export function listingRobotsMetadata(params: ListingParams): Metadata["robots"] {
  return isListingVariant(params) ? { index: false, follow: true } : undefined;
}
