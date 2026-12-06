// Browser-safe: comparable guaranteed pay for the minimum-pay filter and the "highest pay" sort.
//
// Listings state pay in their own currency and unit ("USD 300 for the campaign" for 3 videos). To compare them we
// put guaranteed pay per video in approximate US dollars. Exchange rates are fixed and only used to filter and
// sort, never shown as a price. Migration 0020 backfilled older listings with the same rule and rates: keep them in step.
import { PERIOD_DAYS } from "./cadence";

export const USD_RATES: Record<string, number> = { USD: 1, EUR: 1.08, GBP: 1.27, CAD: 0.73, AUD: 0.66 };
export const MIN_PAY_OPTIONS = [50, 100, 250, 500] as const;
/** Feed sorts. Empty: featured first, then newest. */
export const SORTS = ["", "new", "pay", "closing"] as const;
export const SORT_LABELS: Record<Sort, string> = { "": "Featured first", new: "Newest", pay: "Highest pay", closing: "Closing soon" };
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

export function minPayValue(value: unknown): number | null {
  const n = Number(value);
  return (MIN_PAY_OPTIONS as readonly number[]).includes(n) ? n : null;
}

export const minPayLabel = (value: number) => `$${value}+ per video`;
