import { z } from "zod";
import { VIDEO_PLATFORMS, parseVideoUrl, type VideoPlatform } from "./space-video";

/**
 * Example videos on a job listing: links to videos the brand likes or wants creators to match. Client-safe: the
 * /post-job form checks links with the same rules the server uses. Server side: example-videos.ts.
 */

export const EXAMPLE_VIDEO_LIMITS = { max: 3, maxNote: 200 } as const;

/** A stored example video. `file` is the thumbnail in /job-media, when the platform gave one. */
export interface ExampleVideo { url: string; platform: VideoPlatform; title: string; file: string | null; note: string }

const MEDIA_FILE = /^[a-f0-9]{32}\.(png|jpg|gif|webp)$/;
export const isJobMediaFile = (file: string) => MEDIA_FILE.test(file);
export const jobMediaPath = (file: string | null | undefined) => file && MEDIA_FILE.test(file) ? `/job-media/${file}` : null;
export const platformLabel = (platform: string) => VIDEO_PLATFORMS[platform as VideoPlatform] ?? "Video";

/** Why a pasted link can't be used, or "" when it can (an empty link is fine: the field is optional). */
export function exampleVideoProblem(raw: string) {
  const value = raw.trim();
  if (!value || parseVideoUrl(value)) return "";
  const host = (() => { try { return new URL(value).hostname; } catch { return ""; } })();
  return /drive\.google|dropbox|icloud|wetransfer/i.test(host)
    ? "File-sharing links can’t be shown on listings. Use the video’s TikTok, Instagram, YouTube or Vimeo link."
    : "Use a TikTok, Instagram, YouTube or Vimeo video link";
}

/** What the form sends: up to 3 links, each with an optional note. Links are stored in their canonical form, once each. */
export const exampleVideosSchema = z.array(z.object({
  url: z.string().trim().min(1).max(2000).transform((value, ctx) => {
    const link = parseVideoUrl(value);
    if (!link) { ctx.addIssue({ code: "custom", message: exampleVideoProblem(value) }); return z.NEVER; }
    return link.url;
  }),
  note: z.string().trim().max(EXAMPLE_VIDEO_LIMITS.maxNote, `Keep each note under ${EXAMPLE_VIDEO_LIMITS.maxNote} characters`).default(""),
})).max(EXAMPLE_VIDEO_LIMITS.max, `Add up to ${EXAMPLE_VIDEO_LIMITS.max} example videos`).default([])
  .transform(videos => videos.filter((video, index) => videos.findIndex(other => other.url === video.url) === index));
export type ExampleVideoInput = z.infer<typeof exampleVideosSchema>[number];

/** The stored column, read defensively: anything malformed is left out. */
export function parseExampleVideos(json: string | null | undefined): ExampleVideo[] {
  if (!json) return [];
  let rows: unknown;
  try { rows = JSON.parse(json); } catch { return []; }
  if (!Array.isArray(rows)) return [];
  return rows.flatMap((row: Partial<ExampleVideo>) => {
    const link = typeof row?.url === "string" ? parseVideoUrl(row.url) : null;
    if (!link) return [];
    return [{ url: link.url, platform: link.platform, title: typeof row.title === "string" ? row.title : "",
      file: typeof row.file === "string" && MEDIA_FILE.test(row.file) ? row.file : null, note: typeof row.note === "string" ? row.note : "" }];
  }).slice(0, EXAMPLE_VIDEO_LIMITS.max);
}
