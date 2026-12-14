// Client-safe: how a poster's listing reads on their dashboard, and what they can do with it next.
import { FEATURED_DAYS } from "./featured-terms";

export type ListingFacts = {
  status: string; closingAt: string | null;
  featuredPaidAt?: string | null; featuredUntil?: string | null; featuredRefundedAt?: string | null;
};
export type ListingPhase = "review" | "changes" | "live" | "closing" | "closed" | "rejected" | "unavailable";
export type FeaturePhase = "none" | "pending" | "active" | "ended" | "refunded";

/** A live listing counts as closing soon inside this window, when extending it starts to matter. */
export const CLOSING_SOON_DAYS = 3;
/** How much one extension adds, and the furthest out a closing date can be pushed. */
export const EXTEND_DAYS = 14;
export const EXTEND_MAX_DAYS = 90;

const DAY = 86400_000;
const daysUntil = (iso: string, now: string) => Math.max(0, Math.ceil((new Date(iso).getTime() - new Date(now).getTime()) / DAY));

export function listingPhase(job: ListingFacts, now = new Date().toISOString()): ListingPhase {
  if (job.status === "pending_review") return "review";
  if (job.status === "needs_changes") return "changes";
  if (job.status === "rejected") return "rejected";
  if (job.status === "closed") return "closed";
  if (job.status !== "published") return "unavailable";
  if (job.closingAt && job.closingAt <= now) return "closed";
  if (job.closingAt && new Date(job.closingAt).getTime() - new Date(now).getTime() <= CLOSING_SOON_DAYS * DAY) return "closing";
  return "live";
}

export function featurePhase(job: ListingFacts, now = new Date().toISOString()): FeaturePhase {
  if (job.featuredRefundedAt) return "refunded";
  if (job.featuredUntil && job.featuredUntil > now) return "active";
  if (job.featuredUntil) return "ended";
  if (job.featuredPaidAt) return "pending";
  return "none";
}

/** When the paid 14 days began, for marking it on a chart. */
export function featuredFrom(job: ListingFacts) {
  return job.featuredUntil ? new Date(new Date(job.featuredUntil).getTime() - FEATURED_DAYS * DAY).toISOString() : null;
}

/** Whole days left, so 2.3 days reads "Closes in 2 days", not 3. */
export function closesLabel(closingAt: string, now = new Date().toISOString()) {
  const days = Math.floor((new Date(closingAt).getTime() - new Date(now).getTime()) / DAY);
  return days <= 0 ? "Closes today" : days === 1 ? "Closes tomorrow" : `Closes in ${days} days`;
}

export function featureLabel(job: ListingFacts, now = new Date().toISOString()) {
  switch (featurePhase(job, now)) {
    case "active": { const days = daysUntil(job.featuredUntil!, now); return `Featured · ${days} ${days === 1 ? "day" : "days"} left`; }
    case "pending": return "Featured · starts when approved";
    case "ended": return "Featuring ended";
    case "refunded": return "Refunded";
    default: return null;
  }
}

/** A live listing whose feature is running could buy extra rail spots (each ran its own 14 days). Not offered since 2026-12-09. */
export function canAddSpots(job: ListingFacts, now = new Date().toISOString()) {
  return ["live", "closing"].includes(listingPhase(job, now)) && featurePhase(job, now) === "active";
}

/** A listing can be featured while it is waiting for review or live, and not already paid for (a featured one renews instead). */
export function canFeature(job: ListingFacts, now = new Date().toISOString()) {
  const phase = listingPhase(job, now);
  return ["review", "live", "closing"].includes(phase) && featurePhase(job, now) === "none";
}

/** A live listing that was featured can renew: while its feature runs (the new days start where it ends) or after it ended. */
export function canRenew(job: ListingFacts, now = new Date().toISOString()) {
  return ["live", "closing"].includes(listingPhase(job, now)) && ["active", "ended"].includes(featurePhase(job, now));
}

/** The closing date one extension would set, or null when it can't be extended. */
export function extendedClosing(job: ListingFacts, now = new Date().toISOString()) {
  if (!["live", "closing"].includes(listingPhase(job, now)) || !job.closingAt) return null;
  const next = new Date(new Date(job.closingAt).getTime() + EXTEND_DAYS * DAY);
  return next.getTime() <= new Date(now).getTime() + EXTEND_MAX_DAYS * DAY ? next.toISOString() : null;
}
