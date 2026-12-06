// Browser-safe: how often a brief says creators post, compared with the deliverables the brand entered.
//
// Brands paste briefs like "Post 1-2 TikToks a day" and then pick "4 videos per month", which makes the pay per
// video look ten times better than it is. The form shows a hint and review gets a flag when the two disagree.
import type { VIDEO_PERIODS } from "./structured-terms";

type Period = (typeof VIDEO_PERIODS)[number];
type Repeating = Exclude<Period, "campaign">;

/** Days in each period, for comparing counts across periods. A month counts as 30 days. */
export const PERIOD_DAYS: Record<Repeating, number> = { day: 1, week: 7, month: 30 };

export interface StatedCadence { min: number; max: number; per: Repeating; phrase: string }

const CONTENT = String.raw`(?:videos?|tiktoks?|reels?|shorts|clips?|posts?|pieces?\s+of\s+content|ugc\s+videos?)`;
const COUNTED = new RegExp(String.raw`\b(\d{1,3})(?:\s*(?:[–-]|to)\s*(\d{1,3}))?\s+(?:[\w’'-]+\s+){0,3}?${CONTENT}\s*(?:a|per|each|every|\/)\s*(day|week|month)\b`, "i");
const DAILY = new RegExp(String.raw`\b(?:post(?:ing)?|upload(?:ing)?|publish(?:ing)?)\s+(?:[\w’'-]+\s+){0,3}?daily\b|\bdaily\s+${CONTENT}`, "i");

/** The first posting rate a brief states, such as "1-2 TikToks a day" or "post daily", or null. */
export function statedCadence(text: string): StatedCadence | null {
  const counted = COUNTED.exec(text);
  if (counted) {
    const a = Number(counted[1]), b = Number(counted[2] || counted[1]);
    if (a > 0 && b > 0) return { min: Math.min(a, b), max: Math.max(a, b), per: counted[3].toLowerCase() as Repeating, phrase: counted[0].trim() };
  }
  const daily = DAILY.exec(text);
  return daily ? { min: 1, max: 1, per: "day", phrase: daily[0].trim() } : null;
}

const perMonth = (count: number, per: Repeating) => Math.round(count * PERIOD_DAYS.month / PERIOD_DAYS[per]);
const range = (min: number, max: number) => min === max ? `${min}` : `${min}–${max}`;

/**
 * A sentence explaining how the brief's posting rate disagrees with the entered deliverables, or null when they
 * roughly agree (within 2x) or the brief states no rate. "In total" counts are only flagged when they are under
 * half of one month at the stated rate.
 */
export function cadenceMismatch(description: string, videos: number, per: Period): string | null {
  const stated = statedCadence(description);
  if (!stated || !(videos > 0)) return null;
  const low = perMonth(stated.min, stated.per), high = perMonth(stated.max, stated.per);
  const entered = `${videos} video${videos === 1 ? "" : "s"} ${per === "campaign" ? "in total" : `per ${per}`}`;
  const about = stated.per === "month" ? "" : ` (about ${range(low, high)} a month)`;
  const says = `The brief says “${stated.phrase}”${about}, but the deliverables say ${entered}.`;
  if (per === "campaign") return videos * 2 <= low ? says : null;
  const monthly = videos * PERIOD_DAYS.month / PERIOD_DAYS[per];
  return monthly * 2 <= low || monthly >= high * 2 ? says : null;
}
