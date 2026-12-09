import type { D1Database, R2Bucket } from "@/cloudflare-env";
import { ApplicationError } from "./applications";
import { VIDEO_PLATFORMS, parseVideoUrl, type VideoLink, type VideoMap } from "./space-video";

/**
 * Images for creator spaces: uploads and video card thumbnails, kept in the CREATOR_MEDIA R2 bucket and served from
 * our own domain at /space-media/<file>, the only image source a space's CSP allows.
 * - The type comes from the file's bytes, not its name or the browser's claim. PNG, JPEG, GIF and WebP only (no SVG).
 * - EXIF, XMP and text metadata are removed before storing, so photos don't publish where they were taken.
 */

export const MEDIA_LIMITS = { maxUploadBytes: 5 * 1024 * 1024, maxUploads: 30, maxThumbBytes: 2 * 1024 * 1024 } as const;
export const IMAGE_TYPES = { png: "image/png", jpg: "image/jpeg", gif: "image/gif", webp: "image/webp" } as const;
type Ext = keyof typeof IMAGE_TYPES;
export const MEDIA_FILE = /^[a-z0-9]{32}\.(png|jpg|gif|webp)$/;

export interface SpaceUpload { id: string; file: string; originalName: string; size: number; createdAt: number }
interface MediaRow { id: string; file: string; original_name: string; size: number; created_at: number; source_url: string | null }

/** The image type of these bytes, by signature. */
export function detectImage(bytes: Uint8Array): Ext | null {
  const ascii = (start: number, text: string) => [...text].every((char, index) => bytes[start + index] === char.charCodeAt(0));
  if (bytes.length > 8 && bytes[0] === 0x89 && ascii(1, "PNG\r\n\x1a\n")) return "png";
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpg";
  if (bytes.length > 6 && (ascii(0, "GIF87a") || ascii(0, "GIF89a"))) return "gif";
  if (bytes.length > 12 && ascii(0, "RIFF") && ascii(8, "WEBP")) return "webp";
  return null;
}

/**
 * Removes location and other metadata: JPEG APP1/APP13/comments, PNG eXIf/text chunks, WebP EXIF/XMP chunks.
 * A file whose structure can't be followed is refused rather than stored as sent, since its metadata would stay in.
 */
export function stripImageMetadata(bytes: Uint8Array, type: Ext): Uint8Array {
  if (type === "jpg") {
    const kept: Uint8Array[] = [bytes.subarray(0, 2)];
    let at = 2;
    for (;;) {
      if (at + 2 > bytes.length || bytes[at] !== 0xff) throw unreadable();
      const marker = bytes[at + 1];
      if (marker === 0xff) { at += 1; continue; } // Fill byte before a marker.
      if (marker === 0xda) break; // Start of scan: the rest is image data.
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { kept.push(bytes.subarray(at, at + 2)); at += 2; continue; } // No length.
      if (marker === 0xd9 || at + 4 > bytes.length) throw unreadable(); // Ended before any image data.
      const length = (bytes[at + 2] << 8) | bytes[at + 3];
      const end = at + 2 + length;
      if (length < 2 || end > bytes.length) throw unreadable();
      if (!(marker === 0xe1 || marker === 0xed || marker === 0xfe)) kept.push(bytes.subarray(at, end));
      at = end;
    }
    kept.push(bytes.subarray(at));
    return concat(kept);
  }
  if (type === "png") {
    const kept: Uint8Array[] = [bytes.subarray(0, 8)];
    let at = 8, ended = false;
    while (!ended && at + 12 <= bytes.length) {
      const length = ((bytes[at] << 24) | (bytes[at + 1] << 16) | (bytes[at + 2] << 8) | bytes[at + 3]) >>> 0;
      const name = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
      const end = at + 12 + length;
      if (end > bytes.length) throw unreadable();
      if (!["eXIf", "tEXt", "iTXt", "zTXt", "tIME"].includes(name)) kept.push(bytes.subarray(at, end));
      at = end;
      ended = name === "IEND";
    }
    if (!ended) throw unreadable();
    return concat(kept);
  }
  if (type === "webp") {
    const kept: Uint8Array[] = [];
    let at = 12;
    while (at + 8 <= bytes.length) {
      const name = String.fromCharCode(...bytes.subarray(at, at + 4));
      const length = (bytes[at + 4] | (bytes[at + 5] << 8) | (bytes[at + 6] << 16) | (bytes[at + 7] << 24)) >>> 0;
      if (at + 8 + length > bytes.length) throw unreadable();
      const end = Math.min(bytes.length, at + 8 + length + (length % 2));
      if (name !== "EXIF" && name !== "XMP ") {
        const chunk = bytes.slice(at, end);
        if (name === "VP8X" && chunk.length > 8) chunk[8] &= ~0x0c; // Clear the EXIF and XMP flags.
        kept.push(chunk);
      }
      at = end;
    }
    const body = concat(kept);
    const header = new Uint8Array(12);
    header.set(bytes.subarray(0, 12));
    new DataView(header.buffer).setUint32(4, body.length + 4, true);
    return concat([header, body]);
  }
  return bytes;
}

const unreadable = () => new ApplicationError("This image couldn't be read. Export it again as PNG or JPEG and retry.", 415);

function concat(parts: Uint8Array[]) {
  const out = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let at = 0;
  for (const part of parts) { out.set(part, at); at += part.length; }
  return out;
}

async function store(db: D1Database, bucket: R2Bucket, userId: string, bytes: Uint8Array, kind: "upload" | "video_thumb", originalName: string, sourceUrl: string | null, now: number) {
  const type = detectImage(bytes);
  if (!type) throw new ApplicationError("Use a PNG, JPEG, GIF or WebP image", 415);
  const clean = stripImageMetadata(bytes, type);
  const id = crypto.randomUUID().replace(/-/g, "");
  const file = `${id}.${type}`;
  await bucket.put(`space-media/${file}`, clean, { httpMetadata: { contentType: IMAGE_TYPES[type], cacheControl: "public, max-age=86400" } });
  await db.prepare(`INSERT INTO creator_space_media (id, user_id, kind, file, original_name, content_type, size, source_url, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(id, userId, kind, file, originalName.slice(0, 200), IMAGE_TYPES[type], clean.length, sourceUrl, now).run();
  return { id, file, originalName: originalName.slice(0, 200), size: clean.length, createdAt: now } satisfies SpaceUpload;
}

export async function listSpaceUploads(db: D1Database, userId: string): Promise<SpaceUpload[]> {
  const rows = await db.prepare("SELECT id, file, original_name, size, created_at, source_url FROM creator_space_media WHERE user_id=? AND kind='upload' ORDER BY created_at DESC")
    .bind(userId).all<MediaRow>();
  return rows.results.map(row => ({ id: row.id, file: row.file, originalName: row.original_name, size: row.size, createdAt: row.created_at }));
}

export async function uploadSpaceImage(db: D1Database, bucket: R2Bucket, userId: string, upload: { name: string; bytes: Uint8Array }, now = Date.now()) {
  if (upload.bytes.length > MEDIA_LIMITS.maxUploadBytes) throw new ApplicationError(`Images can be up to ${MEDIA_LIMITS.maxUploadBytes / 1024 / 1024} MB`, 413);
  const count = await db.prepare("SELECT COUNT(*) AS n FROM creator_space_media WHERE user_id=? AND kind='upload'").bind(userId).first<{ n: number }>();
  if ((count?.n ?? 0) >= MEDIA_LIMITS.maxUploads) throw new ApplicationError(`You can upload up to ${MEDIA_LIMITS.maxUploads} images. Delete one to add another.`, 409);
  return store(db, bucket, userId, upload.bytes, "upload", upload.name, null, now);
}

export async function deleteSpaceUpload(db: D1Database, bucket: R2Bucket, userId: string, id: string) {
  const row = await db.prepare("SELECT file FROM creator_space_media WHERE id=? AND user_id=? AND kind='upload'").bind(id, userId).first<{ file: string }>();
  if (!row) throw new ApplicationError("Image not found", 404);
  await bucket.delete(`space-media/${row.file}`);
  await db.prepare("DELETE FROM creator_space_media WHERE id=?").bind(id).run();
}

/** Deletes every image and thumbnail a creator has (their space was removed). */
export async function deleteAllSpaceMedia(db: D1Database, bucket: R2Bucket, userId: string) {
  const rows = (await db.prepare("SELECT file FROM creator_space_media WHERE user_id=?").bind(userId).all<{ file: string }>()).results;
  if (rows.length) await bucket.delete(rows.map(row => `space-media/${row.file}`));
  await db.prepare("DELETE FROM creator_space_media WHERE user_id=?").bind(userId).run();
}

type Fetch = typeof fetch;

async function getJson(fetcher: Fetch, url: string) {
  const response = await fetcher(url, { signal: AbortSignal.timeout(8000), headers: { Accept: "application/json" } });
  if (!response.ok) return null;
  return await response.json() as Record<string, unknown>;
}

const BROWSER_UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const PREVIEW_UA = "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)";

async function getHtml(fetcher: Fetch, url: string, userAgent: string) {
  const response = await fetcher(url, { signal: AbortSignal.timeout(8000), headers: { "User-Agent": userAgent, Accept: "text/html" } });
  return response.ok ? await response.text() : "";
}

const decodeEntities = (text: string) => text.replace(/&amp;/g, "&").replace(/&quot;/g, "\"").replace(/&#x27;|&#39;/g, "'");
const httpsOnly = (url: string | null | undefined) => url && url.startsWith("https://") ? url : null;

/** The page's og:image, as link previews (Messages, Slack) read it. */
export function ogImage(html: string) {
  const tag = html.match(/<meta[^>]+(?:property|name)=["']og:image["'][^>]*>/i)?.[0];
  const content = tag?.match(/content=["']([^"']+)["']/i)?.[1];
  return httpsOnly(content ? decodeEntities(content) : null);
}

/** A TikTok page's portrait video cover and caption, from the data the page hydrates from. */
export function tiktokPageCover(html: string) {
  const unescape = (value: string) => { try { return JSON.parse(`"${value}"`) as string; } catch { return ""; } };
  const cover = html.match(/"(?:originCover|cover)":"(https:[^"]+)"/)?.[1];
  const desc = html.match(/"desc":"((?:[^"\\]|\\.)*)"/)?.[1];
  return { cover: httpsOnly(cover ? unescape(cover) : null), desc: desc ? unescape(desc) : "" };
}

/**
 * A video link's title and thumbnail URL from its platform. A platform that can't be reached gives an empty title and
 * no thumbnail.
 * - YouTube and Vimeo: oEmbed.
 * - TikTok: its oEmbed stopped returning a thumbnail or title (seen 2026-12-09), so the video page's portrait cover,
 *   else the og:image link-preview card.
 * - Instagram: no public oEmbed; the og:image link previews get.
 */
export async function videoDetails(link: VideoLink, fetcher: Fetch = fetch) {
  let title = "", thumbnail: string | null = null;
  try {
    if (link.platform === "youtube") {
      thumbnail = `https://i.ytimg.com/vi/${link.id}/hqdefault.jpg`;
      title = String((await getJson(fetcher, `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(link.url)}`))?.title ?? "");
    } else if (link.platform === "vimeo") {
      const data = await getJson(fetcher, `https://vimeo.com/api/oembed.json?url=${encodeURIComponent(link.url)}`);
      title = String(data?.title ?? "");
      thumbnail = httpsOnly(typeof data?.thumbnail_url === "string" ? data.thumbnail_url : null);
    } else if (link.platform === "tiktok") {
      const page = tiktokPageCover(await getHtml(fetcher, link.url, BROWSER_UA).catch(() => ""));
      title = page.desc;
      thumbnail = page.cover ?? ogImage(await getHtml(fetcher, link.url, PREVIEW_UA));
    } else if (link.platform === "instagram") {
      thumbnail = ogImage(await getHtml(fetcher, link.url, PREVIEW_UA));
    }
  } catch { /* No title: the card says "Watch on <platform>". */ }
  return { title: title.replace(/\s+/g, " ").trim().slice(0, 140), thumbnail };
}

/** A remote thumbnail's bytes when it is a supported image under the size limit, else null. */
export async function getImage(fetcher: Fetch, url: string) {
  const response = await fetcher(url, { signal: AbortSignal.timeout(8000) });
  if (!response.ok) return null;
  const bytes = new Uint8Array(await response.arrayBuffer());
  return bytes.length && bytes.length <= MEDIA_LIMITS.maxThumbBytes && detectImage(bytes) ? bytes : null;
}

/**
 * The video map for a saved space. Videos already resolved keep their entry; new ones get a title and a thumbnail
 * saved to our storage (see videoDetails).
 * Thumbnails no longer linked are deleted. A platform that can't be reached gives a card without a thumbnail.
 */
export async function resolveSpaceVideos(db: D1Database, bucket: R2Bucket, userId: string, urls: string[], previous: VideoMap, fetcher: Fetch = fetch, now = Date.now()) {
  const next: VideoMap = {};
  for (const url of urls) {
    if (previous[url]) { next[url] = previous[url]; continue; }
    const link = parseVideoUrl(url);
    if (!link) continue;
    const { title, thumbnail } = await videoDetails(link, fetcher);
    let file: string | null = null;
    if (thumbnail) {
      try {
        const bytes = await getImage(fetcher, thumbnail);
        if (bytes) file = (await store(db, bucket, userId, bytes, "video_thumb", `${VIDEO_PLATFORMS[link.platform]} thumbnail`, url, now)).file;
      } catch (error) { console.error("Video thumbnail unavailable", url, error); }
    }
    next[url] = { platform: link.platform, title, file };
  }
  const kept = new Set(Object.values(next).map(info => info.file).filter(Boolean));
  const stale = Object.values(previous).map(info => info.file).filter((file): file is string => Boolean(file) && !kept.has(file));
  if (stale.length) {
    await bucket.delete(stale.map(file => `space-media/${file}`));
    await db.batch(stale.map(file => db.prepare("DELETE FROM creator_space_media WHERE user_id=? AND file=? AND kind='video_thumb'").bind(userId, file)));
  }
  return next;
}

/** Serves one stored image. Cached for a day, not longer: a creator who deletes a photo expects it gone soon. */
export async function serveSpaceMedia(bucket: R2Bucket, file: string) {
  if (!MEDIA_FILE.test(file)) return new Response("Not found", { status: 404 });
  const object = await bucket.get(`space-media/${file}`);
  if (!object) return new Response("Not found", { status: 404 });
  const type = IMAGE_TYPES[file.split(".")[1] as Ext];
  // R2's stream type and the DOM's are the same object at runtime but distinct types.
  return new Response(object.body as unknown as BodyInit, { headers: {
    "Content-Type": type, "Cache-Control": "public, max-age=86400", "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'", "Content-Disposition": "inline",
  } });
}
