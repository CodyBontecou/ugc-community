/** Portfolio constants and types shared by the server and the editor. Client-safe. */

export const PORTFOLIO_FORMATS = ["Hook", "Testimonial", "Unboxing", "Demo / how-to", "GRWM", "Voiceover", "Skit", "Before/after", "Raw footage"] as const;
export type PortfolioFormat = (typeof PORTFOLIO_FORMATS)[number];

export const PORTFOLIO_LIMITS = {
  maxItems: 24,
  maxUploads: 12,
  maxFeatured: 3,
  maxFormats: 3,
  maxTitle: 80,
  maxMadeFor: 80,
  maxDurationSeconds: 90,
  maxUploadBytes: 200 * 1024 * 1024,
} as const;

export const UPLOAD_TYPES = ["video/mp4", "video/quicktime", "video/webm"] as const;

export type StreamStatus = "uploading" | "processing" | "ready" | "failed";

/** A portfolio item as the owner's editor sees it. Public pages get PublicPortfolioItem. */
export interface PortfolioItem {
  id: string;
  kind: "link" | "upload";
  url: string | null;
  platform: string | null;
  streamId: string | null;
  streamStatus: StreamStatus | null;
  durationSeconds: number | null;
  thumbnail: string | null;
  title: string;
  formats: PortfolioFormat[];
  madeFor: string | null;
  featured: boolean;
  position: number;
  hidden: boolean;
  hiddenNote: string | null;
  /** Uploads Stream finished: waiting for an admin, approved, or not approved (then also hidden). Null for links. */
  review: "waiting" | "approved" | "rejected" | null;
  /** Set when a confirmed job links to this item. */
  verifiedCompany: string | null;
}

export interface PublicPortfolioItem {
  id: string;
  kind: "link" | "upload";
  /** Link items: the video on its platform. */
  url: string | null;
  platformLabel: string;
  /** Upload items: the Stream video to play here. */
  streamId: string | null;
  durationSeconds: number | null;
  thumbnail: string | null;
  title: string;
  formats: PortfolioFormat[];
  madeFor: string | null;
  featured: boolean;
  /** "Hired by Acme Skincare through ugc.community" when a confirmed job links to it. */
  verifiedCompany: string | null;
}

export const PLATFORM_LABELS: Record<string, string> = { youtube: "YouTube", tiktok: "TikTok", instagram: "Instagram", vimeo: "Vimeo" };

export function formatDuration(seconds: number | null) {
  if (seconds === null || !Number.isFinite(seconds)) return "";
  const whole = Math.round(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

/** The player for an uploaded video. Stream serves it; no third-party script runs on our page. */
export const streamPlayerUrl = (streamId: string) => `https://iframe.videodelivery.net/${encodeURIComponent(streamId)}`;
export const streamThumbnailUrl = (streamId: string) => `https://videodelivery.net/${encodeURIComponent(streamId)}/thumbnails/thumbnail.jpg?time=1s&height=640`;
