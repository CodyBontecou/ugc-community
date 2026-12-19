// A creator's availability calendar. Client-safe except the D1 helpers at the bottom, which take the binding.
// Hours are minutes after midnight in the creator's own time zone; dates are "YYYY-MM-DD" in that zone.
import * as z from "zod";
import type { D1Database } from "@/cloudflare-env";

export const DAY_KINDS = ["open", "limited", "booked", "away"] as const;
export type DayKind = (typeof DAY_KINDS)[number];
export type Range = [number, number];
/** Monday first. */
export const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;
export const DEFAULT_HOURS: Range = [540, 1020];
export const STEP = 30;

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const validZone = (zone: string) => { try { new Intl.DateTimeFormat("en-US", { timeZone: zone }); return true; } catch { return false; } };
const range = z.tuple([z.number().int(), z.number().int()])
  .refine(([start, end]) => start >= 0 && end <= 1440 && start < end && start % STEP === 0 && end % STEP === 0, "End time must be after the start time.");

export const availabilitySchema = z.object({
  timezone: z.string().max(64).refine(validZone, "Pick a time zone from the list"),
  weekly: z.array(range.nullable()).length(7),
  days: z.record(z.string().regex(DATE), z.enum(DAY_KINDS)).refine(value => Object.keys(value).length <= 800, "Too many days"),
  overrides: z.record(z.string().regex(DATE), z.array(range).min(1).max(4)
    .refine(list => [...list].sort((a, b) => a[0] - b[0]).every((item, index, sorted) => !index || sorted[index - 1][1] <= item[0]), "Hours on one day can’t overlap."))
    .refine(value => Object.keys(value).length <= 800, "Too many days"),
  capacity: z.number().int().min(1).max(30),
  convert: z.boolean(),
  shared: z.boolean(),
});
export type Availability = z.infer<typeof availabilitySchema>;

export function emptyAvailability(timezone = "America/Chicago"): Availability {
  return { timezone, weekly: [DEFAULT_HOURS, DEFAULT_HOURS, DEFAULT_HOURS, DEFAULT_HOURS, DEFAULT_HOURS, null, null], days: {}, overrides: {}, capacity: 2, convert: true, shared: false };
}

// ---- dates ----
export const dateKey = (year: number, month: number, day: number) => `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
export function parseKey(key: string) { const [year, month, day] = key.split("-").map(Number); return { year, month, day }; }
/** 0 = Monday. */
export function weekdayOf(key: string) { const { year, month, day } = parseKey(key); return (new Date(Date.UTC(year, month - 1, day)).getUTCDay() + 6) % 7; }
export function addDays(key: string, days: number) { const { year, month, day } = parseKey(key); const date = new Date(Date.UTC(year, month - 1, day + days)); return dateKey(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate()); }
/** Today's date where the creator is. */
export function todayIn(timezone: string, now = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now).map(part => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}
/** Days of a month as a Monday-first grid: `lead` blanks, then 1..days. */
export function monthGrid(year: number, month: number) {
  return { lead: (new Date(Date.UTC(year, month - 1, 1)).getUTCDay() + 6) % 7, days: new Date(Date.UTC(year, month, 0)).getUTCDate() };
}
export function addMonths(year: number, month: number, count: number) { const index = year * 12 + month - 1 + count; return { year: Math.floor(index / 12), month: index % 12 + 1 }; }
export function monthName(year: number, month: number, style: "long" | "short" = "long") {
  return new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString("en-US", { month: style, year: "numeric", timeZone: "UTC" });
}
export function dayLabel(key: string, withWeekday = true) {
  const { year, month, day } = parseKey(key);
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString("en-US", { ...(withWeekday ? { weekday: "short" } : {}), month: "short", day: "numeric", timeZone: "UTC" });
}

// ---- hours ----
/** The hours a painted day has: its own, else the weekly hours for that weekday, else 9 to 5. */
export function rangesFor(availability: Pick<Availability, "days" | "overrides" | "weekly">, key: string): Range[] {
  const kind = availability.days[key];
  if (kind !== "open" && kind !== "limited") return [];
  return availability.overrides[key] || [availability.weekly[weekdayOf(key)] || DEFAULT_HOURS];
}
export function clock(minutes: number, short = false) {
  const wrapped = ((minutes % 1440) + 1440) % 1440;
  const hour = Math.floor(wrapped / 60), minute = wrapped % 60, suffix = hour >= 12 ? "PM" : "AM";
  const hour12 = hour % 12 || 12;
  const time = minute ? `${hour12}:${String(minute).padStart(2, "0")}` : String(hour12);
  return short ? time : `${time} ${suffix}`;
}
export const rangeLabel = ([start, end]: Range) => `${clock(start)} – ${clock(end)}`;
export const shortRange = ([start, end]: Range) => `${clock(start, true)}–${clock(end, true)}`;
export function duration([start, end]: Range) { const minutes = end - start; if (minutes <= 0) return ""; const hours = Math.floor(minutes / 60), rest = minutes % 60; return `${hours}h${rest ? ` ${rest}m` : ""}`; }

// ---- time zones ----
/** How far a zone's wall clock is ahead of UTC at an instant, in minutes. */
export function zoneOffset(timezone: string, at: Date) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: timezone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric" }).formatToParts(at).map(part => [part.type, Number(part.value)]));
  return Math.round((Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour % 24, parts.minute) - Math.floor(at.getTime() / 60000) * 60000) / 60000);
}
/** The minutes on `key` in `from` as minutes on that same date in `to` (may fall outside 0..1440 when the date shifts). */
export function shiftMinutes(key: string, minutes: number, from: string, to: string) {
  if (from === to) return minutes;
  const { year, month, day } = parseKey(key);
  const guess = new Date(Date.UTC(year, month - 1, day, 0, minutes));
  let instant = guess.getTime() - zoneOffset(from, guess) * 60000;
  instant = guess.getTime() - zoneOffset(from, new Date(instant)) * 60000;
  return minutes + zoneOffset(to, new Date(instant)) - zoneOffset(from, new Date(instant));
}
export const shiftRange = (key: string, [start, end]: Range, from: string, to: string): Range => [shiftMinutes(key, start, from, to), shiftMinutes(key, end, from, to)];
/** "CT", "ET", "GMT+1"… and a city for the zone. */
export function zoneAbbr(timezone: string, at = new Date()) {
  return new Intl.DateTimeFormat("en-US", { timeZone: timezone, timeZoneName: "shortGeneric" }).formatToParts(at).find(part => part.type === "timeZoneName")?.value || timezone;
}
export const zoneCity = (timezone: string) => (timezone.split("/").pop() || timezone).replace(/_/g, " ");
/** Hours between two zones right now, e.g. "1 hour ahead of Maya". */
export function zoneGap(viewer: string, creator: string, at = new Date()) {
  const hours = (zoneOffset(viewer, at) - zoneOffset(creator, at)) / 60;
  if (!hours) return null;
  const amount = Math.abs(hours), unit = amount === 1 ? "hour" : "hours";
  return `${Number.isInteger(amount) ? amount : amount.toFixed(1)} ${unit} ${hours > 0 ? "ahead of" : "behind"}`;
}
export const COMMON_ZONES = [
  "America/Los_Angeles", "America/Denver", "America/Phoenix", "America/Chicago", "America/New_York", "America/Toronto", "America/Mexico_City", "America/Sao_Paulo",
  "Europe/London", "Europe/Dublin", "Europe/Paris", "Europe/Berlin", "Europe/Madrid", "Europe/Stockholm", "Africa/Lagos", "Africa/Johannesburg",
  "Asia/Dubai", "Asia/Kolkata", "Asia/Singapore", "Asia/Manila", "Asia/Tokyo", "Australia/Sydney", "Pacific/Auckland",
];

// ---- summaries ----
export function nextOpening(availability: Pick<Availability, "days" | "overrides" | "weekly" | "timezone">, now = new Date()) {
  const today = todayIn(availability.timezone, now);
  const key = Object.keys(availability.days).filter(day => day >= today && availability.days[day] === "open").sort()[0];
  return key ? { key, ranges: rangesFor(availability, key) } : null;
}
export function openDaysCount(availability: Pick<Availability, "days" | "timezone">, now = new Date()) {
  const today = todayIn(availability.timezone, now);
  return Object.entries(availability.days).filter(([day, kind]) => day >= today && (kind === "open" || kind === "limited")).length;
}

/** What brands may see: open and limited days from today on, with their hours. Booked and away are dropped, so the reason never leaves the server. */
export type PublicAvailability = {
  timezone: string; capacity: number; convert: boolean; updatedAt: string;
  days: Record<string, "open" | "limited">; hours: Record<string, Range[]>;
  next: { key: string; ranges: Range[] } | null;
};
export function publicView(availability: Availability, updatedAt: string, now = new Date(), months = 3): PublicAvailability {
  const today = todayIn(availability.timezone, now);
  const { year, month } = parseKey(today);
  const end = addMonths(year, month, months);
  const last = dateKey(end.year, end.month, 1);
  const days: PublicAvailability["days"] = {}, hours: PublicAvailability["hours"] = {};
  for (const [key, kind] of Object.entries(availability.days)) {
    if (key < today || key >= last || (kind !== "open" && kind !== "limited")) continue;
    days[key] = kind; hours[key] = rangesFor(availability, key);
  }
  return { timezone: availability.timezone, capacity: availability.capacity, convert: availability.convert, updatedAt, days, hours, next: nextOpening(availability, now) };
}
/** The short chip on profile cards: "Open Dec 14", "Open today", or null when nothing is open. */
export function openChip(next: PublicAvailability["next"], timezone: string, now = new Date()) {
  if (!next) return null;
  const today = todayIn(timezone, now);
  return next.key === today ? "Open today" : next.key === addDays(today, 1) ? "Open tomorrow" : `Open ${dayLabel(next.key, false)}`;
}

// ---- storage ----
export type AvailabilityRow = Row;
type Row = { timezone: string; weekly_json: string; days_json: string; overrides_json: string; capacity: number; convert_times: number; shared: number; updated_at: string };
export function fromRow(row: Row): Availability {
  return availabilitySchema.parse({ timezone: row.timezone, weekly: JSON.parse(row.weekly_json), days: JSON.parse(row.days_json), overrides: JSON.parse(row.overrides_json), capacity: row.capacity, convert: row.convert_times === 1, shared: row.shared === 1 });
}
export async function getAvailability(db: D1Database, userId: string) {
  const row = await db.prepare("SELECT * FROM board_creator_availability WHERE user_id=?").bind(userId).first<Row>();
  return row ? { availability: fromRow(row), updatedAt: row.updated_at } : null;
}
/**
 * Saves the whole calendar. Past days are kept as they were (they can't change), and days that aren't
 * open or limited lose any hours of their own.
 */
export async function saveAvailability(db: D1Database, userId: string, input: unknown, now = new Date()) {
  const next = availabilitySchema.parse(input);
  const previous = (await getAvailability(db, userId))?.availability;
  const today = todayIn(next.timezone, now);
  const days: Availability["days"] = {}, overrides: Availability["overrides"] = {};
  for (const [key, kind] of Object.entries(previous?.days || {})) if (key < today) days[key] = kind;
  for (const [key, kind] of Object.entries(next.days)) if (key >= today) days[key] = kind;
  for (const [key, list] of Object.entries(previous?.overrides || {})) if (key < today && days[key]) overrides[key] = list;
  for (const [key, list] of Object.entries(next.overrides)) if (key >= today && (days[key] === "open" || days[key] === "limited")) overrides[key] = [...list].sort((a, b) => a[0] - b[0]);
  const saved = { ...next, days, overrides }, updatedAt = now.toISOString();
  await db.prepare(`INSERT INTO board_creator_availability (user_id, timezone, weekly_json, days_json, overrides_json, capacity, convert_times, shared, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET timezone=excluded.timezone, weekly_json=excluded.weekly_json, days_json=excluded.days_json,
    overrides_json=excluded.overrides_json, capacity=excluded.capacity, convert_times=excluded.convert_times, shared=excluded.shared, updated_at=excluded.updated_at`)
    .bind(userId, saved.timezone, JSON.stringify(saved.weekly), JSON.stringify(days), JSON.stringify(overrides), saved.capacity, saved.convert ? 1 : 0, saved.shared ? 1 : 0, updatedAt).run();
  return { availability: saved, updatedAt };
}
/** A creator's shared calendar as brands see it, or null when it isn't shared. */
export async function sharedAvailability(db: D1Database, userId: string, now = new Date()) {
  const found = await getAvailability(db, userId).catch(() => null);
  return found?.availability.shared ? publicView(found.availability, found.updatedAt, now) : null;
}

/** "Open Dec 14" chips for directory cards, keyed by public slug, for creators who share their calendar. */
export async function openChipsBySlug(db: D1Database, slugs: string[], now = new Date()) {
  const chips = new Map<string, string>();
  if (!slugs.length) return chips;
  const rows = await db.prepare(`SELECT p.public_slug, a.* FROM board_creator_availability a JOIN board_creator_profiles p ON p.user_id=a.user_id
    WHERE a.shared=1 AND p.public_slug IN (${slugs.map(() => "?").join(",")})`).bind(...slugs).all<Row & { public_slug: string }>().catch(() => ({ results: [] as (Row & { public_slug: string })[] }));
  for (const row of rows.results) {
    try { const availability = fromRow(row); const chip = openChip(nextOpening(availability, now), availability.timezone, now); if (chip) chips.set(row.public_slug, chip); } catch { /* a bad row just shows no chip */ }
  }
  return chips;
}
