/** Portfolio constants and types shared by the server and the editor. Client-safe. */

export const PORTFOLIO_FORMATS = ["Hook", "Testimonial", "Unboxing", "Demo / how-to", "GRWM", "Voiceover", "Skit", "Before/after", "Raw footage"] as const;
export type PortfolioFormat = (typeof PORTFOLIO_FORMATS)[number];

export const PORTFOLIO_LIMITS = {
  maxItems: 24,
  maxFeatured: 3,
  maxFormats: 3,
  maxTitle: 80,
  maxMadeFor: 80,
} as const;

/** A portfolio item as the owner's editor sees it. Public pages get PublicPortfolioItem. */
export interface PortfolioItem {
  id: string;
  url: string;
  platform: string;
  thumbnail: string | null;
  title: string;
  formats: PortfolioFormat[];
  madeFor: string | null;
  featured: boolean;
  position: number;
  hidden: boolean;
  hiddenNote: string | null;
  /** Set when a confirmed job links to this item. */
  verifiedCompany: string | null;
}

export interface PublicPortfolioItem {
  id: string;
  /** The video on its platform. */
  url: string;
  platformLabel: string;
  thumbnail: string | null;
  title: string;
  formats: PortfolioFormat[];
  madeFor: string | null;
  featured: boolean;
  /** "Hired by Acme Skincare through ugc.community" when a confirmed job links to it. */
  verifiedCompany: string | null;
}

export const PLATFORM_LABELS: Record<string, string> = { youtube: "YouTube", tiktok: "TikTok", instagram: "Instagram", vimeo: "Vimeo" };
