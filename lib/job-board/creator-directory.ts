import type { CreatorProfile } from "./profiles";
import { PORTFOLIO_FORMATS, type PortfolioFormat } from "./portfolio-shared";
import { startingRate } from "./rates";

export const DIRECTORY_PLATFORMS = ["tiktok", "instagram", "youtube"] as const;
export type DirectoryPlatform = (typeof DIRECTORY_PLATFORMS)[number];

/** Reads the directory's ?q= and ?platform= values; anything unknown means no filter. */
export function directoryFilters(params: { q?: string | string[]; platform?: string | string[] }) {
  const one = (value?: string | string[]) => (Array.isArray(value) ? value[0] : value) ?? "";
  const q = one(params.q).trim().slice(0, 100);
  const platform = one(params.platform);
  return { q, platform: (DIRECTORY_PLATFORMS as readonly string[]).includes(platform) ? platform as DirectoryPlatform : null };
}

/**
 * Creators matching every word of the search (in name, headline, niches, location or bio, case and
 * accents ignored) and, when a platform is chosen, linking to that platform.
 */
export function filterCreators<T extends { profile: CreatorProfile }>(creators: T[], { q, platform }: { q: string; platform: DirectoryPlatform | null }) {
  const fold = (text: string) => text.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const words = fold(q).split(/\s+/).filter(Boolean);
  return creators.filter(({ profile }) => {
    if (platform && !profile[platform]) return false;
    if (!words.length) return true;
    const haystack = fold([profile.name, profile.headline, profile.niches, profile.location, profile.bio].join(" "));
    return words.every(word => haystack.includes(word));
  });
}

export const DIRECTORY_SORTS = { verified: "Most verified jobs", recent: "Recently updated", rate: "Lowest rate" } as const;
export type DirectorySort = keyof typeof DIRECTORY_SORTS;
export const MAX_RATE_OPTIONS = [100, 150, 250, 500, 1000] as const;

/** Reads ?format= (repeatable), ?verified=1, ?max= (dollars) and ?sort=; anything unknown means no filter, or the default sort. */
export function communityFilters(params: { format?: string | string[]; verified?: string | string[]; max?: string | string[]; sort?: string | string[] }, defaultSort: DirectorySort = "verified") {
  const one = (value?: string | string[]) => (Array.isArray(value) ? value[0] : value) ?? "";
  const formats = [...new Set((Array.isArray(params.format) ? params.format : params.format ? [params.format] : [])
    .filter((format): format is PortfolioFormat => (PORTFOLIO_FORMATS as readonly string[]).includes(format)))];
  const max = Number(one(params.max));
  const sort = one(params.sort);
  return {
    formats,
    verified: one(params.verified) === "1",
    maxRate: (MAX_RATE_OPTIONS as readonly number[]).includes(max) ? max : null,
    sort: (sort in DIRECTORY_SORTS ? sort : defaultSort) as DirectorySort,
  };
}
export type CommunityFilters = ReturnType<typeof communityFilters>;

export interface DirectoryExtras { verified: number; videos: number; formats: PortfolioFormat[]; thumbnails: string[]; publicRate: number | null }

/** The creator's public "From $X", or null when they hide their rates or have none. */
export function publicStartingRate(profile: CreatorProfile) {
  return (profile.ratesVisibility ?? "applications") === "public" ? startingRate(profile.rates) : null;
}

/**
 * Keeps creators who show every chosen format, have verified work when asked, and start at or under the maximum
 * rate (creators who hide rates are left out of a rate filter). Then sorts: most verified jobs (ties: more videos,
 * then most recently updated), recently updated, or lowest public rate (creators without one last).
 */
export function refineCreators<T extends { updatedAt: string; extras: DirectoryExtras }>(creators: T[], filters: CommunityFilters) {
  const kept = creators.filter(({ extras }) => {
    if (filters.verified && !extras.verified) return false;
    if (filters.formats.some(format => !extras.formats.includes(format))) return false;
    if (filters.maxRate !== null && (extras.publicRate === null || extras.publicRate > filters.maxRate)) return false;
    return true;
  });
  const recent = (a: T, b: T) => b.updatedAt.localeCompare(a.updatedAt);
  if (filters.sort === "recent") return kept.sort(recent);
  if (filters.sort === "rate") return kept.sort((a, b) => (a.extras.publicRate ?? Infinity) - (b.extras.publicRate ?? Infinity) || recent(a, b));
  return kept.sort((a, b) => b.extras.verified - a.extras.verified || b.extras.videos - a.extras.videos || recent(a, b));
}
