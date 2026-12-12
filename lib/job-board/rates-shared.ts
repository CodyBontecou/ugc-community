/**
 * A creator's starting rates (docs/specs/phase-1-portfolio-and-verified-work.md, A2): fields, types and display helpers.
 * Free of zod so the public Worker can render rates (lib/public-site); the input schemas are in ./rates.
 * Whole US dollars, all optional. `visibility`: "public" (profile and directory), "applications" (only in applications
 * they send), or "hidden". Stored in the profile JSON, so each application keeps the rates it was sent with.
 */
export const RATE_FIELDS = [
  { key: "oneVideo", label: "One video", addOn: false },
  { key: "bundle3", label: "Bundle of 3 videos", addOn: false },
  { key: "rawFootage", label: "Raw footage", addOn: true },
  { key: "paidUsage30", label: "Paid usage, per 30 days", addOn: true },
  { key: "whitelisting30", label: "Whitelisting, per 30 days", addOn: true },
  { key: "rush", label: "Rush, under 72 hours", addOn: true },
] as const;
export type RateKey = (typeof RATE_FIELDS)[number]["key"];
export const RATE_VISIBILITY = ["public", "applications", "hidden"] as const;
export type RateVisibility = (typeof RATE_VISIBILITY)[number];

export type Rates = Partial<Record<RateKey, number | null>>;

/** The rates a reader may see: public ones on public pages; on an application, unless the creator hid them. */
export function visibleRates(profile: { rates?: Rates; ratesVisibility?: RateVisibility }, context: "public" | "application") {
  const visibility = profile.ratesVisibility ?? "applications";
  if (visibility === "hidden") return null;
  if (context === "public" && visibility !== "public") return null;
  return profile.rates ?? null;
}

export function hasRates(rates: Rates | undefined | null) {
  return Boolean(rates && RATE_FIELDS.some(field => rates[field.key]));
}

/** "$150", or "+$50" for an add-on. */
export function formatRate(value: number, addOn = false) {
  return `${addOn ? "+" : ""}$${value.toLocaleString("en-US")}`;
}

/** The rate lines to show, in order, skipping blanks. */
export function rateLines(rates: Rates | undefined | null) {
  if (!rates) return [];
  return RATE_FIELDS.filter(field => rates[field.key]).map(field => ({ key: field.key, label: field.label, value: formatRate(rates[field.key]!, field.addOn) }));
}

/** The "From $X" figure: the one-video rate, else the lowest base rate. */
export function startingRate(rates: Rates | undefined | null) {
  if (!rates) return null;
  return rates.oneVideo ?? rates.bundle3 ?? null;
}

/** Parses "$1,200" or "1200" from a form field into whole dollars; blank is null. */
export function parseRateInput(text: string): number | null | "invalid" {
  const clean = text.replace(/[$,\s]/g, "");
  if (!clean) return null;
  if (!/^\d{1,6}$/.test(clean)) return "invalid";
  return Number(clean);
}
