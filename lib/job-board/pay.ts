// Browser-safe: comparable guaranteed pay for the minimum-pay filter and the "highest pay" sort.
//
// Listings state pay in their own currency and unit ("USD 300 for the campaign" for 3 videos). To compare them we
// put guaranteed pay per video in approximate US dollars. Exchange rates are fixed and only used to filter and
// sort, never shown as a price. Migration 0020 backfilled older listings with the same rule and rates: keep them in step.
import { PERIOD_DAYS } from "./cadence";

export const USD_RATES: Record<string, number> = { USD: 1, EUR: 1.08, GBP: 1.27, CAD: 0.73, AUD: 0.66 };
/** The pay slider's top: $10,000 per video. At the top the range has no upper limit ("$10,000+"). */
export const PAY_MAX = 10_000;
/** The pay slider's stops, in USD per video: close together where most listings pay, wider apart above. */
export const PAY_STOPS = [0, 25, 50, 75, 100, 150, 200, 250, 300, 400, 500, 750, 1000, 1500, 2000, 2500, 3000, 4000, 5000, 7500, 10_000] as const;
/**
 * Feed sorts. Empty is the default, newest first (owner decision 2026-12-19: "Featured first" is no longer a sort; live
 * Featured listings are pinned above every sort instead). "new" is the old name for newest, kept so links keep working.
 */
export const SORTS = ["", "pay", "closing"] as const;
export const SORT_LABELS: Record<Sort, string> = { "": "Newest", pay: "Highest pay", closing: "Closing soon" };
export const sortValue = (value: unknown): Sort => (SORTS as readonly unknown[]).includes(value) ? value as Sort : "";
export type Sort = (typeof SORTS)[number];

export interface PayTerms { unit?: string | null; currency?: string | null; per?: string | null; videos?: number | null }

/** Guaranteed pay per video in approximate USD, or null when pay isn't guaranteed or can't be put per video. */
export function perVideoUsd(compensationType: string, amount: number | null | undefined, terms: PayTerms | null | undefined): number | null {
  if (!["cash", "mixed"].includes(compensationType) || !amount || amount <= 0 || !terms) return null;
  const rate = USD_RATES[terms.currency || ""];
  const videos = Number(terms.videos);
  if (!rate || !(videos > 0)) return null;
  const periods: Record<string, string> = { per_campaign: "campaign", per_week: "week", per_month: "month" };
  let perVideo: number | null = null;
  if (terms.unit === "per_video") perVideo = amount;
  else if (terms.unit && periods[terms.unit] === terms.per) perVideo = amount / videos;
  // "2 videos per day" paid per week or month: count the videos in that period (a month is 30 days).
  else if (terms.per === "day" && (terms.unit === "per_week" || terms.unit === "per_month")) perVideo = amount / (videos * PERIOD_DAYS[periods[terms.unit] as "week" | "month"]);
  return perVideo === null ? null : Math.round(perVideo * rate * 100) / 100;
}

/** The pay terms stored in a structured submission's JSON, or null for listings without them. */
export function storedPayTerms(submissionTerms: string | null | undefined): PayTerms | null {
  if (!submissionTerms) return null;
  try {
    const terms = JSON.parse(submissionTerms) as { pay?: { unit?: string; currency?: string }; deliverables?: { per?: string; videos?: number } };
    return { unit: terms.pay?.unit, currency: terms.pay?.currency, per: terms.deliverables?.per, videos: terms.deliverables?.videos };
  } catch { return null; }
}

/** A minimum pay filter: whole dollars above 0 and up to PAY_MAX, else null (no minimum). */
export function minPayValue(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isInteger(n) && n > 0 && n <= PAY_MAX ? n : null;
}

/** A maximum pay filter: whole dollars from 1 to below PAY_MAX, else null (no maximum; the slider's top means "and up"). */
export function maxPayValue(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isInteger(n) && n > 0 && n < PAY_MAX ? n : null;
}

/** The slider stop nearest a dollar amount. */
export function payStop(value: number) {
  let best = 0;
  PAY_STOPS.forEach((stop, index) => { if (Math.abs(stop - value) < Math.abs(PAY_STOPS[best] - value)) best = index; });
  return best;
}

/** The dollar amount at a slider stop, or null for a position that isn't one. */
export function stopValue(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isInteger(n) && n >= 0 && n < PAY_STOPS.length ? PAY_STOPS[n] : null;
}

/** Min and max pay from a query string: dollars (min, max) or slider stops (minStep, maxStep, sent by the slider
 *  form without JavaScript). A min above the max is swapped. */
export function payRange(one: (key: string) => string): { minPay: number | null; maxPay: number | null } {
  const minPay = minPayValue(one("min") || stopValue(one("minStep")));
  const maxPay = maxPayValue(one("max") || stopValue(one("maxStep")));
  if (minPay !== null && maxPay !== null && minPay > maxPay) return { minPay: maxPay, maxPay: maxPayValue(minPay) };
  return { minPay, maxPay };
}

const dollars = (value: number) => `$${value.toLocaleString("en-US")}`;
export const minPayLabel = (value: number) => `${dollars(value)}+ per video`;
/** "$100–$500 per video", "$250+ per video", "Up to $500 per video", or "Any amount". */
export function payRangeLabel(minPay: number | null | undefined, maxPay: number | null | undefined) {
  if (minPay && maxPay !== null && maxPay !== undefined) return minPay === maxPay ? `${dollars(minPay)} per video` : `${dollars(minPay)}–${dollars(maxPay)} per video`;
  if (minPay) return minPayLabel(minPay);
  if (maxPay !== null && maxPay !== undefined) return `Up to ${dollars(maxPay)} per video`;
  return "Any amount";
}
