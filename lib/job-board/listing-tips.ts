// Tips on the post-job form, from how listings did in the feed (analytics_events, 2026-12-05 to 12-11):
// - Of feed visitors who saw a listing, 15% opened ones with guaranteed pay (cash or base + bonus) and 6% opened
//   commission-only ones. Guaranteed listings got 58 clicks to the brand's site; the 8 commission-only ones got 1.
// - Titles that state the pay ("$500/month", "$10–15/video") were among the most opened, even low in the feed.
// The numbers in the copy below come from that week; update them when the measurement is redone.
import { PAY_UNIT_LABELS, type PAY_UNITS } from "./structured-terms";

export const GUARANTEED_TYPES = ["cash", "mixed"] as const;
export const isGuaranteed = (type: string) => (GUARANTEED_TYPES as readonly string[]).includes(type);

/** The tip shown under the compensation type when it has no guaranteed pay; null when none applies. */
export function basePayTip(type: string): string | null {
  if (type === "affiliate") return "Last week creators opened 6% of the commission-only listings they saw in the feed, and 15% of listings with guaranteed pay. A small base per video, with your commission as the bonus, gets you into the second group.";
  if (type === "performance_only") return "Last week creators opened 6% of the listings paying only by results that they saw in the feed, and 15% of listings with guaranteed pay. A small base per video, with the view pay as the bonus, gets you into the second group.";
  if (type === "gifted_or_unpaid") return "Last week creators opened 15% of listings with guaranteed pay in the feed, and about a third as many of the rest. Even a small fee per video helps.";
  return null;
}

const SYMBOLS: Record<string, string> = { USD: "$", CAD: "CA$", AUD: "A$", EUR: "€", GBP: "£" };
const SHORT_UNITS: Record<(typeof PAY_UNITS)[number], string> = { per_video: "/video", per_week: "/week", per_month: "/month", per_campaign: "" };

/** The pay as a creator would scan it in a title, e.g. "$500/month" or "€40/video". Null without an amount. */
export function titlePay(amount: string | number | null | undefined, unit: string, currency: string): string | null {
  const value = Number(amount);
  if (!Number.isFinite(value) || value <= 0) return null;
  const text = value.toLocaleString("en-US", { maximumFractionDigits: Number.isInteger(value) ? 0 : 2 });
  const short = SHORT_UNITS[unit as keyof typeof SHORT_UNITS];
  const suffix = short ?? ` ${PAY_UNIT_LABELS[unit as keyof typeof PAY_UNIT_LABELS] || ""}`.trimEnd();
  return `${SYMBOLS[currency] || `${currency} `}${text}${suffix}`;
}

/** Whether a title already states an amount of money ("$500", "USD 20", "20 EUR", "€15"). */
export function statesPay(title: string) {
  return /[$€£]\s?\d|\d\s?[$€£]|\b(USD|EUR|GBP|CAD|AUD)\s?\d|\d\s?(USD|EUR|GBP|CAD|AUD)\b/i.test(title);
}

/** The title with the pay added at the end, kept within the field's limit. */
export function withPay(title: string, pay: string, maxLength = 200) {
  const base = title.trim().replace(/[\s–—|,-]+$/, "");
  const next = base ? `${base} — ${pay}` : pay;
  return next.length <= maxLength ? next : null;
}
