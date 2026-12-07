// Browser-safe helpers shared by the alert signup form, alert emails and RSS: no zod, no email code, so the
// public Worker's static feed page stays small.
import { PAY_LABELS } from "./display";
import { maxPayValue, minPayValue, payRangeLabel } from "./pay";
import type { JobFilters } from "./search";
import { TAG_INFO, isTag } from "./tags";

export const SITE = "https://ugc.community";
export const FREQUENCIES = ["daily", "weekly"] as const;
export type Frequency = (typeof FREQUENCIES)[number];

/** "TikTok jobs · Guaranteed cash · $100–$500 per video · matching “serum”", or "All new UGC jobs". */
export function describeAlert(alert: { q: string; pay: string; tag: string; min_pay?: number | null; minPay?: number | null; max_pay?: number | null; maxPay?: number | null }) {
  const minPay = minPayValue(alert.min_pay ?? alert.minPay), maxPay = maxPayValue(alert.max_pay ?? alert.maxPay);
  const parts = [
    isTag(alert.tag) ? TAG_INFO[alert.tag].heading.replace(/ UGC jobs$/, " jobs") : "",
    alert.pay ? PAY_LABELS[alert.pay] : "",
    minPay || maxPay !== null ? payRangeLabel(minPay, maxPay) : "",
    alert.q ? `matching “${alert.q}”` : "",
  ].filter(Boolean);
  return parts.length ? parts.join(" · ") : "All new UGC jobs";
}

/** The query string that reproduces these filters, for the feed's own and alternate links. */
export function filterQuery(filters: Omit<JobFilters, "page" | "sort">) {
  const query = new URLSearchParams();
  if (filters.q) query.set("q", filters.q);
  if (filters.pay) query.set("pay", filters.pay);
  if (filters.tag) query.set("tag", filters.tag);
  if (filters.minPay) query.set("min", String(filters.minPay));
  if (filters.maxPay !== null && filters.maxPay !== undefined) query.set("max", String(filters.maxPay));
  return query.size ? `?${query}` : "";
}

