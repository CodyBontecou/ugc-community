// Browser-safe labels and colors for the v3 cards, rails and ranked rows (lib/job-board/showcase.ts).

/** Brand tiles until listings carry logos: a solid color for the initial, plus light and dark card tints. */
const SWATCHES = [
  { solid: "#0F766E", tint: "#E6F4F1", tintDark: "#0E201D", edge: "#C6E6DF", edgeDark: "#16332E" },
  { solid: "#9D174D", tint: "#FCEBF2", tintDark: "#2A111B", edge: "#F5CFDE", edgeDark: "#43192B" },
  { solid: "#4338CA", tint: "#EEF0FF", tintDark: "#15172E", edge: "#D6DAFB", edgeDark: "#232750" },
  { solid: "#B45309", tint: "#FFF3E0", tintDark: "#28190A", edge: "#F8DDB4", edgeDark: "#3F2810" },
  { solid: "#1D4ED8", tint: "#EAF1FE", tintDark: "#0F1A30", edge: "#CCDCFB", edgeDark: "#1B2C50" },
  { solid: "#065F46", tint: "#E8F5EF", tintDark: "#0D1F18", edge: "#C9E7D8", edgeDark: "#163428" },
  { solid: "#7C2D12", tint: "#FBEEE8", tintDark: "#25140D", edge: "#F1D5C8", edgeDark: "#3D2116" },
  { solid: "#6D28D9", tint: "#F3EEFF", tintDark: "#1C1430", edge: "#E0D4FB", edgeDark: "#30234F" },
  { solid: "#BE123C", tint: "#FDECEF", tintDark: "#2A1116", edge: "#F7CFD8", edgeDark: "#441A23" },
  { solid: "#0E7490", tint: "#E6F5F9", tintDark: "#0C1F26", edge: "#C3E5EE", edgeDark: "#15343F" },
] as const;
export type Swatch = { solid: string; tint: string; tintDark: string; edge: string; edgeDark: string };

/** The same company always gets the same color. */
export function brandSwatch(company: string): Swatch {
  let hash = 0;
  for (const char of company.trim().toLowerCase()) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return SWATCHES[hash % SWATCHES.length];
}
export function brandInitial(company: string) {
  return (company.trim().match(/[\p{L}\p{N}]/u)?.[0] || "?").toUpperCase();
}

/** "$16.67", "$25", "$1.2k". */
export function usdShort(value: number) {
  if (value >= 10000) return `$${Math.round(value / 1000)}k`;
  if (value >= 1000) return `$${(value / 1000).toFixed(1).replace(/\.0$/, "")}k`;
  return Number.isInteger(value) ? `$${value}` : `$${value.toFixed(2)}`;
}

const SHORT_PAY: Record<string, string> = { cash: "Cash", mixed: "Base + bonus", performance_only: "Performance", affiliate: "Commission", gifted_or_unpaid: "Product", unspecified: "See brief" };
type Payable = { pay_per_video_usd?: number | null; compensation_type: string };
/** The big number in a row or card: per-video pay when the listing states it, else the kind of pay. */
export function payFigure(job: Payable) {
  return job.pay_per_video_usd ? { value: usdShort(job.pay_per_video_usd), unit: "per video", numeric: true } : { value: SHORT_PAY[job.compensation_type] || "See brief", unit: "", numeric: false };
}

const PERIOD: Record<string, string> = { month: "/mo", week: "/wk", day: "/day", campaign: "" };
type Counted = Payable & { videos?: number | null; video_period?: string | null };
/** "30/mo", "3", or "—". */
export function videosLabel(job: Counted) {
  return job.videos ? `${job.videos}${PERIOD[job.video_period || "campaign"] ?? ""}` : "—";
}
/** Pay per video times videos: "$500/mo", "$900", or "—" when either is unknown. */
export function totalLabel(job: Counted) {
  if (!job.videos || !job.pay_per_video_usd) return "—";
  const per = { day: 30, week: 4 }[job.video_period || ""] || 1;
  const period = job.video_period === "campaign" || !job.video_period ? "" : "/mo";
  return `${usdShort(Math.round(job.pay_per_video_usd * job.videos * per))}${period}`;
}

/** One line under a title: the deliverables, else the start of the brief. */
export function oneLiner(job: { deliverables: string | null; description: string }) {
  const text = (job.deliverables || job.description || "").replace(/\s+/g, " ").trim();
  return text.length > 120 ? `${text.slice(0, 119).replace(/\s+\S*$/, "")}…` : text;
}

/** Below these the hero leaves a stat out rather than show a small number (owner decision 2026-12-09). */
export const HERO_MIN = { jobs: 10, cash: 3, monthly: 500 };
type HeroStatsInput = { total: number; cash: number; minPay: number | null; maxPay: number | null; maxMonthly: number | null };
export type HeroStat = { before?: string; value: string; after?: string };
/** The hero's stat line: "14 open jobs · 9 pay cash · $5–$100 per video · up to $1,500/mo". Empty on a thin board. */
export function heroStats(stats: HeroStatsInput | null | undefined): HeroStat[] {
  if (!stats || stats.total < HERO_MIN.jobs) return [];
  const line: HeroStat[] = [{ value: String(stats.total), after: "open jobs" }];
  if (stats.cash >= HERO_MIN.cash) line.push({ value: String(stats.cash), after: "pay cash" });
  if (stats.minPay && stats.maxPay) {
    const lo = usdShort(Math.round(stats.minPay)), hi = usdShort(Math.round(stats.maxPay));
    line.push({ value: lo === hi ? hi : `${lo}–${hi}`, after: "per video" });
  }
  if (stats.maxMonthly && stats.maxMonthly >= HERO_MIN.monthly) line.push({ before: "up to", value: `$${Math.round(stats.maxMonthly).toLocaleString("en-US")}/mo` });
  return line;
}
