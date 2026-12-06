// Browser-safe job tags: the platforms a brief is for, the brand's niche, and whether it is open worldwide.
// Each tag has a landing page at /ugc-jobs/<tag>, works as a feed filter, and can be followed by alerts and RSS.

export const PLATFORM_TAGS = ["tiktok", "instagram", "youtube"] as const;
export const NICHES = ["beauty", "fashion", "fitness", "wellness", "food", "tech", "apps", "gaming", "home", "pets", "travel", "parenting", "finance", "lifestyle"] as const;
export const REACH_TAGS = ["worldwide"] as const;
export const TAGS = [...PLATFORM_TAGS, ...NICHES, ...REACH_TAGS] as const;
export type Tag = (typeof TAGS)[number];
export type Niche = (typeof NICHES)[number];
export const MAX_NICHES = 3;

interface TagInfo { label: string; group: "platform" | "niche" | "reach"; heading: string; intro: string }
const niche = (label: string, examples: string): TagInfo => ({
  label, group: "niche", heading: `${label} UGC jobs`,
  intro: `UGC jobs from ${examples} brands. Every listing shows the pay, deliverables and usage rights before you apply.`,
});
export const TAG_INFO: Record<Tag, TagInfo> = {
  tiktok: { label: "TikTok", group: "platform", heading: "TikTok UGC jobs", intro: "Brands hiring creators for TikTok videos and Spark Ads. Compare pay, deliverables and usage rights before you apply." },
  instagram: { label: "Instagram Reels", group: "platform", heading: "Instagram Reels UGC jobs", intro: "Brands hiring creators for Instagram Reels. Compare pay, deliverables and usage rights before you apply." },
  youtube: { label: "YouTube Shorts", group: "platform", heading: "YouTube Shorts UGC jobs", intro: "Brands hiring creators for YouTube Shorts. Compare pay, deliverables and usage rights before you apply." },
  beauty: niche("Beauty & skincare", "beauty, skincare, haircare and cosmetics"),
  fashion: niche("Fashion", "fashion, apparel, jewelry and accessories"),
  fitness: niche("Fitness", "fitness, sportswear and gym equipment"),
  wellness: niche("Health & wellness", "health, supplements and wellness"),
  food: niche("Food & drink", "food, drink and kitchen"),
  tech: niche("Tech & gadgets", "consumer tech, gadgets and electronics"),
  apps: niche("Apps & software", "app, software and SaaS"),
  gaming: niche("Gaming", "gaming and esports"),
  home: niche("Home & living", "home, decor, cleaning and garden"),
  pets: niche("Pets", "pet food, toys and pet care"),
  travel: niche("Travel", "travel, hospitality and experiences"),
  parenting: niche("Parenting & baby", "baby, kids and family"),
  finance: niche("Finance", "fintech, banking and personal finance"),
  lifestyle: niche("Lifestyle", "lifestyle, gifts and everyday products"),
  worldwide: { label: "Open worldwide", group: "reach", heading: "Worldwide UGC jobs", intro: "UGC jobs open to creators in any country. Compare pay, deliverables and usage rights before you apply." },
};

export function isTag(value: unknown): value is Tag {
  return typeof value === "string" && (TAGS as readonly string[]).includes(value);
}

/** Tags in a stable order (platforms, niches, reach), without duplicates or unknown values. */
export function normalizeTags(values: readonly unknown[]): Tag[] {
  const wanted = new Set(values.filter(isTag));
  return TAGS.filter(tag => wanted.has(tag));
}

/** The comma-separated tags column the feed queries return. */
export function parseTags(value: string | null | undefined): Tag[] {
  return value ? normalizeTags(value.split(",")) : [];
}

/** Tags for a structured brand submission. "Other" platforms have no tag page. */
export function submissionTags(input: { platforms: readonly string[]; niches: readonly string[]; worldwide: boolean }): Tag[] {
  return normalizeTags([...input.platforms, ...input.niches, ...(input.worldwide ? ["worldwide"] : [])]);
}

export const tagPath = (tag: Tag) => `/ugc-jobs/${tag}`;
