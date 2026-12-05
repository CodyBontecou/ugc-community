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
  { id: "tiktok", label: "TikTok", tone: "bg-peach-100 text-clay" },
  { id: "instagram", label: "Instagram", tone: "bg-rose-soft text-rose-deep" },
  { id: "youtube", label: "YouTube", tone: "bg-butter-soft text-amber-deep" },
] as const;
export type PlatformId = (typeof PLATFORMS)[number]["id"];

/** The creator's platforms, in a fixed order. */
export function creatorPlatforms(profile: CreatorProfile) {
  return PLATFORMS.filter(platform => profile[platform.id]);
}

/** Their social and portfolio links, each with the chip colours it is shown in. */
export function creatorLinks(profile: CreatorProfile) {
  return [
    ...creatorPlatforms(profile).map(platform => ({ label: platform.label, url: profile[platform.id], tone: platform.tone })),
    ...(profile.portfolio ? [{ label: "Portfolio", url: profile.portfolio, tone: "border-[1.5px] border-field-line bg-surface text-warm-gray-800" }] : []),
  ];
}

// Cover washes for directory cards; dark mode keeps them deep so white initials and text stay readable.
const COVERS = [
  "from-butter to-apricot",
  "from-coral to-rose",
  "from-sun to-coral",
  "from-blush to-butter",
  "from-coral-dark to-sun",
  "from-rose-soft to-coral",
];
export function coverFor(key: string) {
  let hash = 0;
  for (const char of key) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return COVERS[hash % COVERS.length];
}
