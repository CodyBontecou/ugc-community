import type { D1Database, R2Bucket } from "@/cloudflare-env";
import { ApplicationError } from "./applications";
import { IMAGE_TYPES, detectImage, stripImageMetadata } from "./space-media";
import { NO_BRAND, PROFILE_IMAGE, isAccent, type AccentId, type OwnBrand, type ProfileImageKind, type PublicBrand } from "./profile-brand-shared";

/**
 * Creator brand kit storage (migration 0026). Photo and header live in CREATOR_MEDIA under profile-media/ and go live
 * at once; anyone can report them (community_reports 'profile_images') and an admin can hide either one, after which
 * pages fall back to initials or the default cover. Uploading a new image replaces the old file and clears its hide.
 */

const FILE = /^[a-f0-9]{32}\.(png|jpg|webp)$/;
type Ext = keyof typeof IMAGE_TYPES;
const KEY = (file: string) => `profile-media/${file}`;
const url = (file: string | null) => file && FILE.test(file) ? `/profile-media/${file}` : null;

interface Row { user_id: string; photo_file: string | null; header_file: string | null; accent: string | null; photo_hidden_at: number | null; header_hidden_at: number | null }
const COLUMNS = "user_id, photo_file, header_file, accent, photo_hidden_at, header_hidden_at";

const toPublic = (row: Row | null): PublicBrand => ({
  photo: row && row.photo_hidden_at === null ? url(row.photo_file) : null,
  header: row && row.header_hidden_at === null ? url(row.header_file) : null,
  accent: row && isAccent(row.accent) ? row.accent : null,
});

async function row(db: D1Database, userId: string) {
  return db.prepare(`SELECT ${COLUMNS} FROM board_creator_profiles WHERE user_id=?`).bind(userId).first<Row>();
}

/** The kit public pages show. A creator without a profile, or a failed lookup (before migration 0026), gets none. */
export async function publicBrand(db: D1Database, userId: string): Promise<PublicBrand> {
  try { return toPublic(await row(db, userId)); }
  catch (error) { console.error("Profile brand unavailable", error); return NO_BRAND; }
}

/** Kits for many creators at once (directory cards). Missing on failure: cards fall back to the defaults. */
export async function publicBrands(db: D1Database, userIds: string[]) {
  const out = new Map<string, PublicBrand>();
  try { await fill(db, userIds, out); } catch (error) { console.error("Profile brands unavailable", error); }
  return out;
}

async function fill(db: D1Database, userIds: string[], out: Map<string, PublicBrand>) {
  for (let at = 0; at < userIds.length; at += 90) {
    const chunk = userIds.slice(at, at + 90);
    if (!chunk.length) continue;
    const rows = await db.prepare(`SELECT ${COLUMNS} FROM board_creator_profiles WHERE user_id IN (${chunk.map(() => "?").join(",")})`).bind(...chunk).all<Row>();
    for (const item of rows.results) out.set(item.user_id, toPublic(item));
  }
}

/** The owner's view: their images even when hidden, so the editor can say so. */
export async function ownBrand(db: D1Database, userId: string): Promise<OwnBrand> {
  const found = await row(db, userId);
  return {
    photo: url(found?.photo_file ?? null), header: url(found?.header_file ?? null), accent: found && isAccent(found.accent) ? found.accent : null,
    photoHidden: found?.photo_hidden_at != null, headerHidden: found?.header_hidden_at != null,
  };
}

async function requireProfile(db: D1Database, userId: string) {
  const found = await row(db, userId);
  if (!found) throw new ApplicationError("Save your creator profile first", 409);
  return found;
}

const column = (kind: ProfileImageKind) => kind === "photo" ? { file: "photo_file", hidden: "photo_hidden_at" } as const : { file: "header_file", hidden: "header_hidden_at" } as const;

/** Stores a new photo or header, replacing the old one. PNG, JPEG or WebP; metadata (location) is removed. */
export async function saveProfileImage(db: D1Database, bucket: R2Bucket, userId: string, kind: ProfileImageKind, bytes: Uint8Array) {
  const limit = PROFILE_IMAGE[kind].maxBytes;
  if (bytes.length > limit) throw new ApplicationError(`${PROFILE_IMAGE[kind].label} can be up to ${limit / 1024 / 1024} MB`, 413);
  const type = detectImage(bytes);
  if (!type || type === "gif") throw new ApplicationError("Use a PNG, JPEG or WebP image", 415);
  const previous = await requireProfile(db, userId);
  const clean = stripImageMetadata(bytes, type);
  const file = `${crypto.randomUUID().replace(/-/g, "")}.${type}`;
  await bucket.put(KEY(file), clean, { httpMetadata: { contentType: IMAGE_TYPES[type], cacheControl: "public, max-age=600" } });
  const { file: fileColumn, hidden } = column(kind);
  await db.prepare(`UPDATE board_creator_profiles SET ${fileColumn}=?, ${hidden}=NULL WHERE user_id=?`).bind(file, userId).run();
  const old = previous[fileColumn];
  if (old && FILE.test(old)) await bucket.delete(KEY(old));
  return ownBrand(db, userId);
}

export async function removeProfileImage(db: D1Database, bucket: R2Bucket, userId: string, kind: ProfileImageKind) {
  const previous = await requireProfile(db, userId);
  const { file: fileColumn, hidden } = column(kind);
  await db.prepare(`UPDATE board_creator_profiles SET ${fileColumn}=NULL, ${hidden}=NULL WHERE user_id=?`).bind(userId).run();
  const old = previous[fileColumn];
  if (old && FILE.test(old)) await bucket.delete(KEY(old));
  return ownBrand(db, userId);
}

export async function setAccent(db: D1Database, userId: string, accent: unknown) {
  if (accent !== null && !isAccent(accent)) throw new ApplicationError("Pick one of the accent colors", 400);
  await requireProfile(db, userId);
  await db.prepare("UPDATE board_creator_profiles SET accent=? WHERE user_id=?").bind(accent as AccentId | null, userId).run();
  return ownBrand(db, userId);
}

/** Moderation: hide one image everywhere, its own URL included. The editor tells the owner until they replace it. */
export async function hideProfileImage(db: D1Database, userId: string, kind: ProfileImageKind, now = Date.now()) {
  const { hidden } = column(kind);
  const result = await db.prepare(`UPDATE board_creator_profiles SET ${hidden}=? WHERE user_id=?`).bind(now, userId).run();
  if (!result.meta.changes) throw new ApplicationError("Profile not found", 404);
}

/**
 * Serves a photo or header that is some creator's current, visible image: a replaced, removed or hidden file 404s even
 * if it is still in the bucket. Cached for 10 minutes only, so a hidden image stops showing soon; every upload gets a
 * new file name, so the short cache costs little.
 */
export async function serveProfileMedia(db: D1Database, bucket: R2Bucket, file: string) {
  if (!FILE.test(file)) return new Response("Not found", { status: 404 });
  const current = await db.prepare(`SELECT 1 AS ok FROM board_creator_profiles WHERE (photo_file=?1 AND photo_hidden_at IS NULL) OR (header_file=?1 AND header_hidden_at IS NULL) LIMIT 1`)
    .bind(file).first<{ ok: number }>();
  if (!current) return new Response("Not found", { status: 404 });
  return serveStoredProfileImage(bucket, file);
}

/** Serves any stored photo or header, hidden ones too. Only for admin review (app/api/admin/profile-media). */
export async function serveStoredProfileImage(bucket: R2Bucket, file: string, cache = "public, max-age=600") {
  if (!FILE.test(file)) return new Response("Not found", { status: 404 });
  const object = await bucket.get(KEY(file));
  if (!object) return new Response("Not found", { status: 404 });
  return new Response(object.body as unknown as BodyInit, { headers: {
    "Content-Type": IMAGE_TYPES[file.split(".")[1] as Ext], "Cache-Control": cache, "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'", "Content-Disposition": "inline",
  } });
}
