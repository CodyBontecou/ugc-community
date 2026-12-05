import type { CreatorProfile } from "../profiles";

export const SOCIAL_PLATFORMS = ["instagram", "tiktok", "youtube"] as const;
export type SocialPlatform = (typeof SOCIAL_PLATFORMS)[number];

const INSTAGRAM_RESERVED = new Set(["p", "reel", "reels", "stories", "explore", "tv", "accounts", "direct", "about", "developer", "legal"]);

function parse(url: string) {
  try {
    const parsed = new URL(url.trim());
    if (!/^https?:$/.test(parsed.protocol)) return null;
    return { host: parsed.hostname.toLowerCase().replace(/^(www\.|m\.|mobile\.)/, ""), parts: parsed.pathname.split("/").filter(Boolean).map(decodeURIComponent) };
  } catch { return null; }
}

/**
 * The account a profile link points at, normalized for lookups and comparison. Instagram and TikTok handles are
 * lowercase without "@". YouTube is "@handle", a "UC…" channel id, or "user:name" for legacy /user/ links.
 */
export function socialHandle(platform: SocialPlatform, url: string): string | null {
  const link = url && parse(url);
  if (!link) return null;
  const [first, second] = link.parts;
  if (platform === "instagram") {
    if (link.host !== "instagram.com" || !first || INSTAGRAM_RESERVED.has(first.toLowerCase())) return null;
    return /^[A-Za-z0-9._]{1,30}$/.test(first) ? first.toLowerCase() : null;
  }
  if (platform === "tiktok") {
    if (link.host !== "tiktok.com" || !first?.startsWith("@")) return null;
    const handle = first.slice(1);
    return /^[A-Za-z0-9._]{2,24}$/.test(handle) ? handle.toLowerCase() : null;
  }
  if (link.host !== "youtube.com" || !first) return null;
  if (first.startsWith("@")) return /^@[A-Za-z0-9._-]{3,30}$/.test(first) ? first.toLowerCase() : null;
  if (first === "channel" && second && /^UC[A-Za-z0-9_-]{22}$/.test(second)) return second;
  if (first === "user" && second && /^[A-Za-z0-9]{1,60}$/.test(second)) return `user:${second}`;
  return null;
}

/** Every platform account the profile links to that stats can be fetched for. */
export function profileSocialHandles(profile: Pick<CreatorProfile, SocialPlatform>) {
  return SOCIAL_PLATFORMS.flatMap(platform => {
    const handle = socialHandle(platform, profile[platform]);
    return handle ? [{ platform, handle }] : [];
  });
}
