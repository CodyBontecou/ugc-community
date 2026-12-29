// Client-safe: what the Featured offer on a live listing says, from the listing's own numbers (docs/job-board.md,
// "Featured offer on the listing report").
import { FEATURED_DAYS } from "./featured-terms";

export type OfferRow = { id: string; title: string; company: string; logo: string | null; deliverables: string; pay: string; unit: string };
export type ListingOffer = {
  kind: "feature" | "renew"; jobId: string; title: string;
  /** Today's price, or for a renewal the price the listing keeps. */
  cents: number; keepsPrice: boolean;
  /** Every featured place is taken, so there is nothing to buy right now. */
  full: boolean;
  /** Set for a listing that sends creators to the brand's own page: where its applications go if they move to the inbox. */
  inboxEmail: string | null;
  featuredUntil: string | null; running: boolean;
  /** This listing, then the two newest others, as the feed would show them. */
  rows: OfferRow[];
};

type Day = { day: string; impressions: number };
const DAY = 86400_000;
/** Views below this say too little to quote, or to call a drop. */
export const OFFER_MIN_VIEWS = 10;
/** "Down" means the last three full days average at most this share of the best day. */
export const OFFER_DROP = 0.6;
/** Full days needed on each side before comparing featured days with the ones before. */
export const COMPARE_MIN_DAYS = 2;
/** The report's days are Puerto Rico calendar days (lib/analytics/postings.ts). */
export const reportDay = (iso: string) => new Date(Date.parse(iso) - 4 * 3600_000).toISOString().slice(0, 10);
const average = (days: Day[]) => days.reduce((sum, d) => sum + d.impressions, 0) / days.length;

export type OfferReason = { kind: "down"; yesterday: number; best: number; bestDay: string } | { kind: "views"; views: number } | null;
/** Why feature it now: its feed views have dropped, or else how many it got. The last day in `daily` is today, still counting. */
export function offerReason(daily: Day[]): OfferReason {
  const full = daily.slice(0, -1), views = daily.reduce((sum, d) => sum + d.impressions, 0);
  const best = full.reduce<Day | null>((top, d) => d.impressions > (top?.impressions ?? 0) ? d : top, null);
  const recent = full.slice(-3), yesterday = full.at(-1);
  if (best && yesterday && best.impressions >= OFFER_MIN_VIEWS && !recent.includes(best)
    && average(recent) <= best.impressions * OFFER_DROP && yesterday.impressions <= best.impressions * OFFER_DROP)
    return { kind: "down", yesterday: yesterday.impressions, best: best.impressions, bestDay: best.day };
  return views >= OFFER_MIN_VIEWS ? { kind: "views", views } : null;
}

/**
 * Feed views a day while featured and before, or null when there is too little to compare or featured days weren't
 * better. Only full days count, and only a first run: after a renewal the start of the first run isn't known here.
 */
export function featuredComparison(daily: Day[], job: { publishedAt?: string | null; featuredPaidAt?: string | null; featuredUntil?: string | null }): { featured: number; before: number } | null {
  if (!job.publishedAt || !job.featuredPaidAt || !job.featuredUntil) return null;
  const started = job.featuredPaidAt > job.publishedAt ? job.featuredPaidAt : job.publishedAt;
  if (Date.parse(job.featuredUntil) - Date.parse(started) > (FEATURED_DAYS + 0.5) * DAY) return null;
  const live = reportDay(job.publishedAt), start = reportDay(started), end = reportDay(job.featuredUntil);
  // The window's first day is partial and its last is today.
  const full = daily.slice(1, -1), before = full.filter(d => d.day > live && d.day < start), featured = full.filter(d => d.day > start && d.day < end);
  if (before.length < COMPARE_MIN_DAYS || featured.length < COMPARE_MIN_DAYS) return null;
  const result = { featured: Math.round(average(featured)), before: Math.round(average(before)) };
  return result.featured >= OFFER_MIN_VIEWS && result.featured > result.before ? result : null;
}

/** The last day of a renewal: another FEATURED_DAYS from where a running feature ends, or from now. */
export const renewedUntil = (offer: Pick<ListingOffer, "featuredUntil" | "running">, now: string) =>
  new Date((offer.running && offer.featuredUntil ? Date.parse(offer.featuredUntil) : Date.parse(now)) + FEATURED_DAYS * DAY).toISOString();

/** The listing's report with the offer open and Featured alone chosen, which is what the price on these links buys. */
export const featuredOfferPath = (jobId: string) => `/dashboard/postings?job=${encodeURIComponent(jobId)}&offer=featured`;
/** Cookie that keeps the strip on the postings overview hidden once dismissed. */
export const OFFER_STRIP_COOKIE = "ugc_offer_strip";
export const OFFER_STRIP_DAYS = 14;
