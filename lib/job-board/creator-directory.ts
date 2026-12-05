import type { CreatorProfile } from "./profiles";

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
