import Link from "next/link";
import type { Source } from "@/lib/analytics/browser";

/** Pieces shared by the creator and listing reports. */
export const reportCard = "rounded-[12px] border border-field-line bg-surface";
export const formatCount = (n: number) => new Intl.NumberFormat("en-US").format(n);
export const formatDay = (value: string) => new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(value.length === 10 ? `${value}T12:00:00Z` : value));
const SOFT = "bg-warm-gray-400 dark:bg-[#6B6B6B]";

const SOURCE_LABELS: Record<Source, string> = {
  direct: "Direct link", internal: "ugc.community", chatgpt: "ChatGPT", perplexity: "Perplexity", claude: "Claude", copilot: "Copilot", gemini: "Gemini",
  google: "Google", bing: "Bing", social: "Social", email: "Email", other: "Other sites",
};
export const sourceLabel = (source: string) => SOURCE_LABELS[source as Source] ?? source;

export function PeriodNav({ days, href }: { days: number; href: (days: number) => string }) {
  return <nav aria-label="Period" className="flex overflow-hidden rounded-[8px] border border-field-line bg-surface">
    {[7, 30, 90].map(option => <Link key={option} href={href(option)} aria-current={days === option ? "page" : undefined}
      className={`inline-flex h-11 flex-1 items-center justify-center whitespace-nowrap px-3.5 text-sm font-medium ${days === option ? "bg-ink text-on-ink" : "text-warm-gray-700 hover:bg-peach-100"}`}>{option} days</Link>)}
  </nav>;
}

/** One bar per day. Dark bars are the days `strong` picks, or the best day. */
export function DayBars({ daily, label, strong, className = "h-[150px] sm:h-[216px]", axis = true }: {
  daily: { day: string; value: number }[]; label: string; strong?: (day: string) => boolean; className?: string; axis?: boolean;
}) {
  const max = Math.max(1, ...daily.map(d => d.value)), best = bestDay(daily);
  const dark = strong ?? ((day: string) => day === best?.day);
  return <>
    <div role="img" aria-label={label} className={`flex items-end gap-[3px] border-b border-field-line sm:gap-1.5 ${className}`}>
      {daily.map(d => <span key={d.day} className={`flex-1 rounded-t-[2px] ${dark(d.day) ? "bg-ink" : SOFT}`} style={{ height: `${d.value ? Math.max(2, d.value / max * 100) : 0}%` }} />)}
    </div>
    {axis && daily.length > 0 && <p className="mt-2 flex justify-between font-mono text-xs text-warm-gray-600"><span>{formatDay(daily[0].day)}</span>{daily.length > 2 && <span>{formatDay(daily[Math.floor(daily.length / 2)].day)}</span>}<span>{formatDay(daily.at(-1)!.day)}</span></p>}
  </>;
}
export function bestDay(daily: { day: string; value: number }[]) {
  const best = daily.reduce<{ day: string; value: number } | null>((top, d) => d.value > (top?.value ?? 0) ? d : top, null);
  return best;
}

/** Horizontal bars, longest first. */
export function BarRows({ rows }: { rows: { label: string; value: number }[] }) {
  const max = Math.max(1, ...rows.map(row => row.value));
  return <ul className="flex flex-col gap-3 text-sm">{rows.map((row, index) => <li key={row.label} className="grid grid-cols-[112px_minmax(0,1fr)_minmax(36px,auto)] items-center gap-2.5">
    <span className="truncate">{row.label}</span>
    <span aria-hidden="true" className="h-2 rounded-[4px] bg-warm-gray-100"><span className={`block h-2 rounded-[4px] ${index ? SOFT : "bg-ink"}`} style={{ width: `${row.value ? Math.max(2, row.value / max * 100) : 0}%` }} /></span>
    <span className="text-right font-mono">{formatCount(row.value)}</span>
  </li>)}</ul>;
}

export function Trend({ now, before, days }: { now: number; before: number; days: number }) {
  const quiet = "block font-mono text-xs leading-snug text-warm-gray-600";
  if (!before) return <span className={quiet}>{now ? `New: none in the prior ${days} days` : `None in the prior ${days} days either`}</span>;
  const change = Math.round((now - before) / before * 100);
  if (!change) return <span className={quiet}>Same as the prior {days} days</span>;
  return <span className={`block font-mono text-xs leading-snug ${change > 0 ? "text-[#0F6B33] dark:text-[#8FE0B5]" : "text-[#C4262F] dark:text-[#FF8A8F]"}`}>
    <span aria-hidden="true">{change > 0 ? "▲" : "▼"} </span><span className="sr-only">{change > 0 ? "Up" : "Down"} </span>{Math.abs(change)}% vs prior {days} days
  </span>;
}

/** The dashed bars next to an empty state. */
export function GhostBars() {
  return <div aria-hidden="true" className="flex h-[84px] flex-[0_0_120px] items-end gap-1.5 border-b-2 border-field-line px-1">{[30, 55, 80].map(height => <span key={height} className="flex-1 rounded-t-[3px] border border-b-0 border-dashed border-field-line-strong" style={{ height: `${height}%` }} />)}</div>;
}
