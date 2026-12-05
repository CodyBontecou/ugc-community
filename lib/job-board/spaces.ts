import { z } from "zod";
import type { D1Database } from "@/cloudflare-env";
import { SPACE_LIMITS, cleanSpace } from "./profile-space";

export interface CreatorSpace { html: string; css: string; enabled: boolean; updatedAt: number }
interface SpaceRow { html: string; css: string; enabled: number; updated_at: number }

export const spaceInputSchema = z.object({
  html: z.string().max(SPACE_LIMITS.maxCodeChars),
  css: z.string().max(SPACE_LIMITS.maxCodeChars),
  enabled: z.boolean().default(true),
}).refine(value => value.html.length + value.css.length <= SPACE_LIMITS.maxCodeChars, `Keep the HTML and CSS under ${SPACE_LIMITS.maxCodeChars / 1000} KB together`)
  .refine(value => value.html.trim().length > 0, "Add some HTML");

const toSpace = (row: SpaceRow): CreatorSpace => ({ html: row.html, css: row.css, enabled: Boolean(row.enabled), updatedAt: row.updated_at });

export async function getCreatorSpace(db: D1Database, userId: string) {
  const row = await db.prepare("SELECT html, css, enabled, updated_at FROM creator_spaces WHERE user_id=?").bind(userId).first<SpaceRow>();
  return row ? toSpace(row) : null;
}

/** The space for a public page, or null when it is off. A storage failure hides it instead of breaking the profile. */
export async function visibleCreatorSpace(db: D1Database, userId: string) {
  const space = await getCreatorSpace(db, userId).catch(error => { console.error("Creator space unavailable", error); return null; });
  return space?.enabled ? { html: space.html, css: space.css } : null;
}

/** Stores the space sanitized. `removed` and `movedStyles` tell the editor what changed. */
export async function saveCreatorSpace(db: D1Database, userId: string, raw: unknown, now = Date.now()) {
  const input = spaceInputSchema.parse(raw);
  const clean = cleanSpace(input);
  await db.prepare(`INSERT INTO creator_spaces (user_id, html, css, enabled, updated_at) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET html=excluded.html, css=excluded.css, enabled=excluded.enabled, updated_at=excluded.updated_at`)
    .bind(userId, clean.html, clean.css, input.enabled ? 1 : 0, now).run();
  return { space: (await getCreatorSpace(db, userId))!, removed: clean.removed, movedStyles: clean.movedStyles };
}

export async function deleteCreatorSpace(db: D1Database, userId: string) {
  await db.prepare("DELETE FROM creator_spaces WHERE user_id=?").bind(userId).run();
}
