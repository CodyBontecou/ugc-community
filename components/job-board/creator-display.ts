import type { CreatorProfile } from "@/lib/job-board/profiles";

export function creatorInitials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map(part => part.charAt(0).toUpperCase()).join("") || "·";
}

export function firstName(name: string) {
  return name.trim().split(/\s+/)[0] || name;
}

export function nicheList(niches: string) {
  return niches.split(",").map(niche => niche.trim()).filter(Boolean);
}

export const PLATFORMS = [
  { id: "tiktok", label: "TikTok", domain: "tiktok.com", tone: "bg-peach-100 text-clay" },
  { id: "instagram", label: "Instagram", domain: "instagram.com", tone: "bg-rose-soft text-rose-deep" },
  { id: "youtube", label: "YouTube", domain: "youtube.com", tone: "bg-butter-soft text-amber-deep" },
] as const;

/**
 * A platform's logo from logo.dev, the same setup as Health.md's website: the publishable (pk_) key is meant for the
 * browser. Requested at 2x for sharp 20px icons. The privacy policy names logo.dev as a provider.
 */
const LOGO_DEV_TOKEN = "pk_O_ZGdx4QSLCUENuM4MHPlg";
export const platformLogo = (domain: string) => `https://img.logo.dev/${domain}?token=${LOGO_DEV_TOKEN}&size=64&format=png&retina=true`;
export type PlatformId = (typeof PLATFORMS)[number]["id"];

/** The creator's platforms, in a fixed order. */
export function creatorPlatforms(profile: Pick<CreatorProfile, PlatformId>) {
  return PLATFORMS.filter(platform => profile[platform.id]);
}

/** Their social and portfolio links, each with the chip colours it is shown in. */
export function creatorLinks(profile: CreatorProfile) {
  return [
    ...creatorPlatforms(profile).map(platform => ({ label: platform.label, url: profile[platform.id], tone: platform.tone })),
    ...(profile.portfolio ? [{ label: "Portfolio", url: profile.portfolio, tone: "border-[1.5px] border-field-line bg-surface text-warm-gray-800" }] : []),
  ];
}

