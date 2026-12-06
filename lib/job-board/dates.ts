/** "Dec 15", or "Nov 29, 2027" when the date falls in another year, so a far-off date never reads as past. */
export function formatShortDate(iso: string, now = new Date()) {
  const date = new Date(iso);
  const sameYear = date.getUTCFullYear() === now.getUTCFullYear();
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", ...(sameYear ? {} : { year: "numeric" }), timeZone: "UTC" });
}
