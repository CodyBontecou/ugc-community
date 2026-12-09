import type { D1Database } from "@/cloudflare-env";
import { featuredReport, perListingDay, type FeaturedReport, type GroupStats } from "@/lib/analytics/featured-report";

/**
 * How much more attention Featured gets, for claims shown to brands: /advertise, the Feature checkout panel and the
 * day-3 results email. Rates are per listing-day from the featured report (lib/analytics/featured-report.ts), which
 * puts each listing-day in the Featured or standard group from the listing's paid window, on the server.
 *
 * The metrics are browser-measured apply clicks (both apply-by-email and the brand's link) and brief views. Both are
 * measured the same way for every listing, so the ratio is fair even though consent and blockers hide some visitors.
 * Server-counted outbound clicks are not used here: link-only listings have them and apply-by-email listings don't,
 * so a group with more link-only listings would look better for that alone.
 *
 * A claim is made only when there is enough data to stand behind it, and only when it favours Featured. Otherwise
 * the callers show copy that doesn't depend on numbers.
 */
import { LIFT_DAYS, LIFT_MIN_BASELINE_DAYS, LIFT_MIN_FEATURED_DAYS, LIFT_MIN_LISTINGS, LIFT_MIN_RATIO, OWN_MIN_FEATURED_DAYS, OWN_MIN_RATIO, type Lift } from "./featured-lift-terms";
export { LIFT_DAYS, type Lift, type LiftMetric } from "./featured-lift-terms";

const METRICS = [["clicks", "apply clicks"], ["briefs", "views"]] as const;
const round = (ratio: number) => Math.round(ratio * 10) / 10;

/** The first metric (apply clicks, then views) where `group` beats the standard baseline by `min` or more. */
function compare(group: GroupStats, baseline: GroupStats, min: number): Lift {
  if (baseline.listingDays < LIFT_MIN_BASELINE_DAYS) return null;
  for (const [key, metric] of METRICS) {
    const ours = perListingDay(group, key), rest = perListingDay(baseline, key);
    if (rest > 0 && ours / rest >= min) return { metric, times: round(ours / rest) };
  }
  return null;
}

/** "Featured listings got N× the apply clicks of standard listings": null without enough Featured data. */
export function liftFrom(report: Pick<FeaturedReport, "featured" | "unfeatured">): Lift {
  if (report.featured.listings < LIFT_MIN_LISTINGS || report.featured.listingDays < LIFT_MIN_FEATURED_DAYS) return null;
  return compare(report.featured, report.unfeatured, LIFT_MIN_RATIO);
}

/** "Since it was featured, your listing got N× the views of an average standard listing", per day. */
export function listingLift(report: Pick<FeaturedReport, "unfeatured" | "purchases">, jobId: string): Lift {
  const own = report.purchases.find(row => row.id === jobId)?.featured;
  if (!own || own.listingDays < OWN_MIN_FEATURED_DAYS) return null;
  return compare(own, report.unfeatured, OWN_MIN_RATIO);
}

/** The sentence for pages and emails. */
export const liftSentence = (lift: NonNullable<Lift>) =>
  `Over the last ${LIFT_DAYS} days, Featured listings got ${lift.times}× the ${lift.metric} of standard listings, per day live.`;

// The report reads 30 days of events. Pages that show the claim are public, so it is worked out at most once an
// hour per Worker isolate; the number moves slowly and a stale hour can't overclaim (the gate is in the data).
const CACHE_MS = 3600_000;
let cached: { at: number; report: FeaturedReport } | null = null;
export async function liftReport(db: D1Database, now = new Date(), fresh = false) {
  if (!fresh && cached && now.getTime() - cached.at < CACHE_MS) return cached.report;
  const report = await featuredReport(db, { days: LIFT_DAYS }, now);
  cached = { at: now.getTime(), report };
  return report;
}

/** The site-wide claim, or null. Never throws: a page shows its plain copy if the report fails. */
export async function featuredLift(db: D1Database, now = new Date()): Promise<Lift> {
  try { return liftFrom(await liftReport(db, now)); } catch (error) {
    console.error("Featured lift unavailable", error instanceof Error ? error.message : error);
    return null;
  }
}
