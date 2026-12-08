// Thresholds and types for the Featured lift claim (lib/job-board/featured-lift.ts). No server imports, so client
// components can use them.
export const LIFT_DAYS = 30;
/** The site-wide claim needs at least this many Featured listings and Featured listing-days in the window. */
export const LIFT_MIN_LISTINGS = 3;
export const LIFT_MIN_FEATURED_DAYS = 14;
/** And a standard baseline of at least this many listing-days. */
export const LIFT_MIN_BASELINE_DAYS = 30;
/** Ratios below this aren't worth claiming. */
export const LIFT_MIN_RATIO = 1.5;
/** A buyer's own listing: Featured for at least this many days, compared against the same baseline. */
export const OWN_MIN_FEATURED_DAYS = 2;
export const OWN_MIN_RATIO = 1.2;

export type LiftMetric = "apply clicks" | "views";
export type Lift = { metric: LiftMetric; times: number } | null;
