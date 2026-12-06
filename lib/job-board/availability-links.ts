import type { D1Database } from "@/cloudflare-env";
import { getCreatorProfile } from "./profiles";
import { addDays, dayLabel, getAvailability, nextOpening, openChip, rangeLabel, sharedAvailability, todayIn, weekdayOf, zoneAbbr } from "./availability";

/** Where a creator's shared calendar lives: under their directory page when they're listed, else under their share link. */
export function availabilityPath(profile: { shareId: string; searchable: boolean; publicSlug: string | null }) {
  return profile.searchable && profile.publicSlug ? `/ugc-creators/${profile.publicSlug}/availability` : `/creator-profile/${profile.shareId}/availability`;
}

/** The calendar line for a profile page, or null when the creator doesn't share one (or it can't be read). */
export async function profileCalendar(db: D1Database, userId: string, now = new Date()) {
  try {
    const [availability, profile] = await Promise.all([sharedAvailability(db, userId, now), getCreatorProfile(db, userId)]);
    if (!availability || !profile) return null;
    return { chip: openChip(availability.next, availability.timezone, now), href: availabilityPath(profile) };
  } catch { return null; }
}

/** The profile editor's calendar card: this week and next, the next opening, and how it's shared. Null when none is set up. */
export async function calendarCard(db: D1Database, userId: string, now = new Date()) {
  const found = await getAvailability(db, userId);
  if (!found) return null;
  const { availability } = found;
  const today = todayIn(availability.timezone, now), monday = addDays(today, -weekdayOf(today));
  const strip = Array.from({ length: 14 }, (_, index) => { const key = addDays(monday, index); return key < today ? "past" as const : availability.days[key] ?? null; });
  const next = nextOpening(availability, now);
  const summary = `${availability.capacity} ${availability.capacity === 1 ? "project" : "projects"} a month · ${availability.shared ? "shared on your profile" : "not shared yet"}`;
  return { strip, next: next ? dayLabel(next.key) : null, summary };
}

/** The availability line in application emails, in the creator's time zone, or null when they don't share a calendar. */
export async function emailCalendar(db: D1Database, userId: string, origin = "https://ugc.community", now = new Date()) {
  try {
    const [availability, profile] = await Promise.all([sharedAvailability(db, userId, now), getCreatorProfile(db, userId)]);
    if (!availability || !profile) return null;
    const next = availability.next;
    const opening = next ? `next opening ${dayLabel(next.key)}, ${next.ranges.map(rangeLabel).join(", ")} ${zoneAbbr(availability.timezone, now)}` : "fully booked for now";
    return { text: `${opening} · ${availability.capacity} ${availability.capacity === 1 ? "project" : "projects"} a month`, url: `${origin}${availabilityPath(profile)}` };
  } catch { return null; }
}
