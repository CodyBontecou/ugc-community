import * as z from "zod";
import type { D1Database, R2Bucket } from "@/cloudflare-env";
import { SPACE_LIMITS, cleanSpace } from "./profile-space";
import { deleteAllSpaceMedia, listSpaceUploads, resolveSpaceVideos } from "./space-media";
import type { VideoMap } from "./space-video";

export interface CreatorSpace {
  html: string; css: string; enabled: boolean; videos: VideoMap; updatedAt: number;
  /** Set by moderation: a hidden space isn't shown publicly, whatever `enabled` says. */
  moderation: "ok" | "hidden"; moderationNote: string | null; reviewRequested: boolean;
}
export interface PublicSpace { html: string; css: string; videos: VideoMap }
interface SpaceRow { html: string; css: string; enabled: number; videos_json: string; updated_at: number; moderation: "ok" | "hidden"; moderation_note: string | null; review_requested_at: number | null }

export const spaceInputSchema = z.object({
  html: z.string().max(SPACE_LIMITS.maxCodeChars),
  css: z.string().max(SPACE_LIMITS.maxCodeChars),
  enabled: z.boolean().default(true),
}).refine(value => value.html.length + value.css.length <= SPACE_LIMITS.maxCodeChars, `Keep the HTML and CSS under ${SPACE_LIMITS.maxCodeChars / 1000} KB together`)
  .refine(value => value.html.trim().length > 0, "Add some HTML");

const parseVideos = (json: string): VideoMap => { try { return JSON.parse(json) as VideoMap; } catch { return {}; } };
const toSpace = (row: SpaceRow): CreatorSpace => ({
  html: row.html, css: row.css, enabled: Boolean(row.enabled), videos: parseVideos(row.videos_json), updatedAt: row.updated_at,
  moderation: row.moderation, moderationNote: row.moderation_note, reviewRequested: row.review_requested_at !== null,
});

export async function getCreatorSpace(db: D1Database, userId: string) {
  const row = await db.prepare("SELECT html, css, enabled, videos_json, updated_at, moderation, moderation_note, review_requested_at FROM creator_spaces WHERE user_id=?").bind(userId).first<SpaceRow>();
  return row ? toSpace(row) : null;
}

/** The space for a public page, or null when it is off. A storage failure hides it instead of breaking the profile. */
export async function visibleCreatorSpace(db: D1Database, userId: string): Promise<PublicSpace | null> {
  const space = await getCreatorSpace(db, userId).catch(error => { console.error("Creator space unavailable", error); return null; });
  return space?.enabled && space.moderation === "ok" ? { html: space.html, css: space.css, videos: space.videos } : null;
}

/**
 * Stores the space sanitized: `upload:<name>` becomes the creator's uploaded file of that name, and new video links
 * get their title and thumbnail. `removed` and `movedStyles` tell the editor what changed.
 */
export async function saveCreatorSpace(db: D1Database, bucket: R2Bucket, userId: string, raw: unknown, options: { fetcher?: typeof fetch; now?: number } = {}) {
  const now = options.now ?? Date.now();
  const input = spaceInputSchema.parse(raw);
  const clean = cleanSpace(input, await listSpaceUploads(db, userId));
  const previous = (await getCreatorSpace(db, userId))?.videos ?? {};
  const videos = await resolveSpaceVideos(db, bucket, userId, clean.videos, previous, options.fetcher, now);
  await db.prepare(`INSERT INTO creator_spaces (user_id, html, css, enabled, videos_json, updated_at) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET html=excluded.html, css=excluded.css, enabled=excluded.enabled, videos_json=excluded.videos_json, updated_at=excluded.updated_at,
      review_requested_at=CASE WHEN creator_spaces.moderation='hidden' THEN excluded.updated_at ELSE NULL END`)
    .bind(userId, clean.html, clean.css, input.enabled ? 1 : 0, JSON.stringify(videos), now).run();
  return { space: (await getCreatorSpace(db, userId))!, removed: clean.removed, movedStyles: clean.movedStyles, missingUploads: clean.unresolved };
}

/**
 * Removes the space and every image and thumbnail that belonged to it. A hidden space keeps its (emptied) row, so
 * deleting and starting over doesn't get around moderation: a new space stays hidden until an admin reviews it.
 */
export async function deleteCreatorSpace(db: D1Database, bucket: R2Bucket, userId: string) {
  await deleteAllSpaceMedia(db, bucket, userId);
  await db.batch([
    db.prepare("UPDATE creator_spaces SET html='', css='', videos_json='{}', enabled=0, review_requested_at=NULL WHERE user_id=? AND moderation='hidden'").bind(userId),
    db.prepare("DELETE FROM creator_spaces WHERE user_id=? AND moderation='ok'").bind(userId),
  ]);
}
