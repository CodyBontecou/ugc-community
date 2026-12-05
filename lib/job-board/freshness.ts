// Browser-safe: "Posted 3d ago" labels for the feed.
const DAY = 86400_000;
/** "today", "yesterday", "3d ago", "2w ago", then the date ("Oct 4"). Null for a missing or invalid date. */
export function postedAgo(value: string | null | undefined, now = Date.now()) {
  const at = value ? Date.parse(value) : NaN;
  if (Number.isNaN(at)) return null;
  const days = Math.max(0, Math.floor((now - at) / DAY));
  if (days === 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 14) return `${days}d ago`;
  if (days < 35) return `${Math.floor(days / 7)}w ago`;
  return new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(at));
}
/** Listings published in the last two days get a "New" badge. */
export const isNew = (value: string | null | undefined, now = Date.now()) => Boolean(value && now - Date.parse(value) < 2 * DAY);
