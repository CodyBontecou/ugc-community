// Client-safe terms of the paid add-ons sold next to "featured" (lib/job-board/upgrades.ts).
// Like featured, each window starts when the listing is published and a rejected listing is refunded.
export const UPGRADE_KIND = "listing_upgrade";
export const UPGRADES = {
  highlight: {
    cents: 2900, days: 30, name: "Highlighted listing",
    pitch: "A coloured row that stands out in the feed",
  },
  bump: {
    cents: 4900, days: 30, everyDays: 7, name: "Auto-bump",
    pitch: "Back to the top of the newest jobs every 7 days",
  },
} as const;
export type UpgradeKind = keyof typeof UPGRADES;
export const UPGRADE_KINDS = Object.keys(UPGRADES) as UpgradeKind[];
export const isUpgradeKind = (value: unknown): value is UpgradeKind => typeof value === "string" && value in UPGRADES;
export function isHighlighted(job: { highlight_until?: string | null }, now = new Date().toISOString()) {
  return Boolean(job.highlight_until && job.highlight_until > now);
}
