import { z } from "zod";
import type { D1Database, R2Bucket } from "@/cloudflare-env";
import { ApplicationError } from "./applications";
import { IMAGE_TYPES, detectImage, getImage, stripImageMetadata, videoDetails } from "./space-media";
import { parseVideoUrl } from "./space-video";
import { StreamError, createDirectUpload, deleteStreamVideo, getStreamVideo, type StreamConfig } from "./stream";
import {
  PLATFORM_LABELS, PORTFOLIO_FORMATS, PORTFOLIO_LIMITS, UPLOAD_TYPES, streamThumbnailUrl,
  type PortfolioFormat, type PortfolioItem, type PublicPortfolioItem, type StreamStatus,
} from "./portfolio-shared";

/**
 * Creator portfolios (docs/specs/phase-1-portfolio-and-verified-work.md, A1 and A1b): up to 24 items, each a video
 * link or a video uploaded to Cloudflare Stream (up to 12). Link thumbnails are stored in CREATOR_MEDIA under
 * portfolio-media/. Public pages show only items that aren't hidden by moderation and, for uploads, are ready and
 * approved by an admin (lib/job-board/upload-review.ts).
 */

interface Row {
  id: string; user_id: string; kind: "link" | "upload"; url: string | null; platform: string | null;
  stream_id: string | null; stream_status: StreamStatus | null; duration_s: number | null; media_file: string | null;
  title: string; formats_json: string; made_for: string | null; featured: number; position: number;
  hidden_at: number | null; hidden_note: string | null; created_at: number; updated_at: number; approved_at?: number | null;
  verified_company?: string | null;
}

const MEDIA_FILE = /^[a-f0-9]{32}\.(png|jpg|gif|webp)$/;
type Ext = keyof typeof IMAGE_TYPES;

const formatsSchema = z.array(z.enum(PORTFOLIO_FORMATS)).max(PORTFOLIO_LIMITS.maxFormats, `Pick up to ${PORTFOLIO_LIMITS.maxFormats} formats`)
  .transform(formats => [...new Set(formats)]);
const titleSchema = z.string().trim().max(PORTFOLIO_LIMITS.maxTitle, `Keep the title under ${PORTFOLIO_LIMITS.maxTitle} characters`);
const madeForSchema = z.string().trim().max(PORTFOLIO_LIMITS.maxMadeFor).transform(value => value || null);

export const linkInputSchema = z.object({
  url: z.string().trim().min(1, "Paste a video link").max(2000),
  title: titleSchema.default(""),
  formats: formatsSchema.default([]),
  madeFor: madeForSchema.default(""),
});
export const uploadInputSchema = z.object({
  title: titleSchema.min(1, "Give the video a title"),
  formats: formatsSchema.default([]),
  madeFor: madeForSchema.default(""),
  name: z.string().trim().max(200).default("video"),
  size: z.number().int().positive(),
  type: z.string(),
  durationSeconds: z.number().nonnegative().nullable().default(null),
});
export const itemUpdateSchema = z.object({
  title: titleSchema.min(1, "Give the video a title").optional(),
  formats: formatsSchema.optional(),
  madeFor: madeForSchema.optional(),
  featured: z.boolean().optional(),
});

const parseFormats = (json: string): PortfolioFormat[] => {
  try { return (JSON.parse(json) as string[]).filter((format): format is PortfolioFormat => (PORTFOLIO_FORMATS as readonly string[]).includes(format)); } catch { return []; }
};
const thumbnailOf = (row: Row) => row.kind === "upload"
  ? (row.stream_id && row.stream_status === "ready" ? streamThumbnailUrl(row.stream_id) : null)
  : (row.media_file ? `/portfolio-media/${row.media_file}` : null);

const toItem = (row: Row): PortfolioItem => ({
  id: row.id, kind: row.kind, url: row.url, platform: row.platform, streamId: row.stream_id, streamStatus: row.stream_status,
  durationSeconds: row.duration_s, thumbnail: thumbnailOf(row), title: row.title, formats: parseFormats(row.formats_json),
  madeFor: row.made_for, featured: Boolean(row.featured), position: row.position, hidden: row.hidden_at !== null, hiddenNote: row.hidden_note,
  review: row.kind !== "upload" || row.stream_status !== "ready" ? null : row.approved_at ? "approved" : row.hidden_at === null ? "waiting" : "rejected",
  verifiedCompany: row.verified_company ?? null,
});

const toPublic = (row: Row): PublicPortfolioItem => ({
  id: row.id, kind: row.kind, url: row.kind === "link" ? row.url : null,
  platformLabel: row.kind === "upload" ? "Plays here" : PLATFORM_LABELS[row.platform ?? ""] ?? "Video",
  streamId: row.kind === "upload" ? row.stream_id : null, durationSeconds: row.duration_s, thumbnail: thumbnailOf(row),
  title: row.title, formats: parseFormats(row.formats_json), madeFor: row.made_for, featured: Boolean(row.featured),
  verifiedCompany: row.verified_company ?? null,
});

// A confirmed job shown on the profile can point at one item; the brand's name shows only if they allowed it.
const SELECT = `SELECT i.*, (SELECT CASE WHEN c.show_company=1 THEN c.company ELSE 'A brand' END FROM board_collabs c
  WHERE c.portfolio_item_id=i.id AND c.user_id=i.user_id AND c.status='confirmed' AND c.hidden_by_creator=0 LIMIT 1) AS verified_company
  FROM creator_portfolio_items i`;

export async function listPortfolio(db: D1Database, userId: string) {
  const rows = (await db.prepare(`${SELECT} WHERE i.user_id=? ORDER BY i.position, i.created_at`).bind(userId).all<Row>()).results;
  return rows.map(toItem);
}

/** Items shown on public pages: not hidden by moderation, and uploads only once Stream says they're ready and an admin approved them. */
export const PUBLIC_ITEM = "i.hidden_at IS NULL AND (i.kind='link' OR (i.stream_status='ready' AND i.approved_at IS NOT NULL))";

export async function publicPortfolio(db: D1Database, userId: string): Promise<PublicPortfolioItem[]> {
  const rows = (await db.prepare(`${SELECT} WHERE i.user_id=? AND ${PUBLIC_ITEM} ORDER BY i.position, i.created_at`).bind(userId).all<Row>()).results;
  return rows.map(toPublic);
}

/** Per creator: how many public items, which formats, and up to three thumbnails (featured first) for directory cards. */
export async function portfolioSummaries(db: D1Database, userIds: string[]) {
  const summaries = new Map<string, { count: number; formats: PortfolioFormat[]; thumbnails: string[] }>();
  for (let start = 0; start < userIds.length; start += 90) {
    const chunk = userIds.slice(start, start + 90);
    if (!chunk.length) continue;
    const rows = (await db.prepare(`SELECT i.* FROM creator_portfolio_items i WHERE i.user_id IN (${chunk.map(() => "?").join(",")}) AND ${PUBLIC_ITEM}
      ORDER BY i.user_id, i.featured DESC, i.position`).bind(...chunk).all<Row>()).results;
    for (const row of rows) {
      const summary = summaries.get(row.user_id) ?? { count: 0, formats: [], thumbnails: [] };
      summary.count += 1;
      for (const format of parseFormats(row.formats_json)) if (!summary.formats.includes(format)) summary.formats.push(format);
      const thumbnail = thumbnailOf(row);
      if (thumbnail && summary.thumbnails.length < 3) summary.thumbnails.push(thumbnail);
      summaries.set(row.user_id, summary);
    }
  }
  return summaries;
}

async function counts(db: D1Database, userId: string) {
  return (await db.prepare(`SELECT COUNT(*) AS total, SUM(CASE WHEN kind='upload' THEN 1 ELSE 0 END) AS uploads,
    SUM(featured) AS featured, COALESCE(MAX(position), -1) AS last FROM creator_portfolio_items WHERE user_id=?`).bind(userId)
    .first<{ total: number; uploads: number | null; featured: number | null; last: number }>()) ?? { total: 0, uploads: 0, featured: 0, last: -1 };
}

async function storeThumbnail(bucket: R2Bucket, bytes: Uint8Array) {
  const type = detectImage(bytes);
  if (!type) return null;
  const file = `${crypto.randomUUID().replace(/-/g, "")}.${type}`;
  await bucket.put(`portfolio-media/${file}`, stripImageMetadata(bytes, type), { httpMetadata: { contentType: IMAGE_TYPES[type], cacheControl: "public, max-age=86400" } });
  return file;
}

async function getRow(db: D1Database, userId: string, id: string) {
  const row = await db.prepare("SELECT * FROM creator_portfolio_items WHERE id=? AND user_id=?").bind(id, userId).first<Row>();
  if (!row) throw new ApplicationError("Video not found", 404);
  return row;
}

async function itemById(db: D1Database, userId: string, id: string) {
  const row = await db.prepare(`${SELECT} WHERE i.id=? AND i.user_id=?`).bind(id, userId).first<Row>();
  if (!row) throw new ApplicationError("Video not found", 404);
  return toItem(row);
}

/** Adds a video link. The platform's title and thumbnail are fetched once, now. */
export async function addLinkItem(db: D1Database, bucket: R2Bucket, userId: string, raw: unknown, options: { fetcher?: typeof fetch; now?: number } = {}) {
  const input = linkInputSchema.parse(raw);
  const link = parseVideoUrl(input.url);
  if (!link) {
    const host = (() => { try { return new URL(input.url).hostname; } catch { return ""; } })();
    throw new ApplicationError(/drive\.google|dropbox|icloud/i.test(host)
      ? "File-sharing links can’t be shown on profiles. Download the file and upload it as a video instead."
      : "Use a TikTok, Instagram, YouTube or Vimeo video link.", 400);
  }
  const now = options.now ?? Date.now();
  const current = await counts(db, userId);
  if (current.total >= PORTFOLIO_LIMITS.maxItems) throw new ApplicationError(`You have ${PORTFOLIO_LIMITS.maxItems} of ${PORTFOLIO_LIMITS.maxItems} videos. Remove one to add another.`, 409);
  const duplicate = await db.prepare("SELECT 1 AS found FROM creator_portfolio_items WHERE user_id=? AND url=?").bind(userId, link.url).first();
  if (duplicate) throw new ApplicationError("That video is already in your portfolio.", 409);
  const fetcher = options.fetcher ?? fetch;
  const details = await videoDetails(link, fetcher);
  let file: string | null = null;
  if (details.thumbnail) {
    try {
      const bytes = await getImage(fetcher, details.thumbnail);
      if (bytes) file = await storeThumbnail(bucket, bytes);
    } catch (error) { console.error("Portfolio thumbnail unavailable", link.url, error); }
  }
  const id = crypto.randomUUID();
  const title = input.title || details.title || `${PLATFORM_LABELS[link.platform]} video`;
  await db.prepare(`INSERT INTO creator_portfolio_items (id, user_id, kind, url, platform, media_file, title, formats_json, made_for, featured, position, created_at, updated_at)
    VALUES (?, ?, 'link', ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`)
    .bind(id, userId, link.url, link.platform, file, title.slice(0, PORTFOLIO_LIMITS.maxTitle), JSON.stringify(input.formats), input.madeFor, current.last + 1, now, now).run();
  return itemById(db, userId, id);
}

/** Looks up a link's title before saving, so the editor can show it. */
export async function previewLink(url: string, fetcher: typeof fetch = fetch) {
  const link = parseVideoUrl(url);
  if (!link) return null;
  const details = await videoDetails(link, fetcher);
  return { platform: PLATFORM_LABELS[link.platform], title: details.title, url: link.url };
}

export async function updateItem(db: D1Database, userId: string, id: string, raw: unknown, now = Date.now()) {
  const input = itemUpdateSchema.parse(raw);
  const row = await getRow(db, userId, id);
  if (input.featured && !row.featured) {
    const current = await counts(db, userId);
    if ((current.featured ?? 0) >= PORTFOLIO_LIMITS.maxFeatured) throw new ApplicationError(`You can feature ${PORTFOLIO_LIMITS.maxFeatured} videos. Unfeature one first.`, 409);
  }
  await db.prepare("UPDATE creator_portfolio_items SET title=?, formats_json=?, made_for=?, featured=?, updated_at=? WHERE id=? AND user_id=?")
    .bind(input.title ?? row.title, JSON.stringify(input.formats ?? parseFormats(row.formats_json)), input.madeFor !== undefined ? input.madeFor : row.made_for,
      input.featured !== undefined ? (input.featured ? 1 : 0) : row.featured, now, id, userId).run();
  return itemById(db, userId, id);
}

/** Saves a new order. `ids` must be exactly the creator's items. */
export async function reorderItems(db: D1Database, userId: string, raw: unknown) {
  const ids = z.array(z.string().max(64)).max(PORTFOLIO_LIMITS.maxItems).parse(raw);
  const current = (await db.prepare("SELECT id FROM creator_portfolio_items WHERE user_id=?").bind(userId).all<{ id: string }>()).results.map(row => row.id);
  if (ids.length !== current.length || new Set(ids).size !== ids.length || !ids.every(id => current.includes(id))) throw new ApplicationError("Your portfolio changed. Reload and try again.", 409);
  await db.batch(ids.map((id, position) => db.prepare("UPDATE creator_portfolio_items SET position=? WHERE id=? AND user_id=?").bind(position, id, userId)));
  return listPortfolio(db, userId);
}

/** Deletes an item, its stored thumbnail and its Stream video. A confirmed job that pointed at it keeps its record. */
export async function deleteItem(db: D1Database, bucket: R2Bucket, stream: StreamConfig | null, userId: string, id: string) {
  const row = await getRow(db, userId, id);
  if (row.media_file && MEDIA_FILE.test(row.media_file)) await bucket.delete(`portfolio-media/${row.media_file}`);
  if (row.stream_id && stream) await deleteStreamVideo(stream, row.stream_id).catch(error => console.error("Stream delete failed", row.stream_id, error));
  await db.batch([
    db.prepare("DELETE FROM creator_portfolio_items WHERE id=? AND user_id=?").bind(id, userId),
    db.prepare("UPDATE board_collabs SET portfolio_item_id=NULL WHERE portfolio_item_id=? AND user_id=?").bind(id, userId),
  ]);
}

/** Starts an upload: checks the limits and the file, then asks Stream for a one-time upload URL. */
export async function startUpload(db: D1Database, stream: StreamConfig | null, userId: string, raw: unknown, now = Date.now()) {
  if (!stream) throw new ApplicationError("Video uploads aren’t switched on yet. Add a link for now.", 503);
  const input = uploadInputSchema.parse(raw);
  if (!(UPLOAD_TYPES as readonly string[]).includes(input.type)) throw new ApplicationError("Use an MP4, MOV or WebM video.", 415);
  if (input.size > PORTFOLIO_LIMITS.maxUploadBytes) throw new ApplicationError(`Videos can be up to ${PORTFOLIO_LIMITS.maxUploadBytes / 1024 / 1024} MB.`, 413);
  if (input.durationSeconds !== null && input.durationSeconds > PORTFOLIO_LIMITS.maxDurationSeconds + 0.5) {
    throw new ApplicationError(`This video is ${Math.floor(input.durationSeconds / 60)}:${String(Math.round(input.durationSeconds % 60)).padStart(2, "0")} long. Uploads can be up to ${PORTFOLIO_LIMITS.maxDurationSeconds} seconds: trim it and try again.`, 400);
  }
  const current = await counts(db, userId);
  if (current.total >= PORTFOLIO_LIMITS.maxItems) throw new ApplicationError(`You have ${PORTFOLIO_LIMITS.maxItems} of ${PORTFOLIO_LIMITS.maxItems} videos. Remove one to add another.`, 409);
  if ((current.uploads ?? 0) >= PORTFOLIO_LIMITS.maxUploads) throw new ApplicationError(`You’ve used all ${PORTFOLIO_LIMITS.maxUploads} uploads. You can still add links.`, 409);
  let upload: Awaited<ReturnType<typeof createDirectUpload>>;
  try { upload = await createDirectUpload(stream, { maxDurationSeconds: PORTFOLIO_LIMITS.maxDurationSeconds, creator: userId, name: input.name }); }
  catch (error) {
    if (error instanceof StreamError && error.outOfStorage) {
      console.error("Stream storage is full or not set up: uploads are refused until minutes are added", error.message);
      throw new ApplicationError("Uploads are paused for now. Add a link instead, or try again in a day or two.", 503);
    }
    throw error;
  }
  const id = crypto.randomUUID();
  await db.prepare(`INSERT INTO creator_portfolio_items (id, user_id, kind, stream_id, stream_status, duration_s, title, formats_json, made_for, featured, position, created_at, updated_at)
    VALUES (?, ?, 'upload', ?, 'uploading', ?, ?, ?, ?, 0, ?, ?, ?)`)
    .bind(id, userId, upload.uid, input.durationSeconds, input.title, JSON.stringify(input.formats), input.madeFor, current.last + 1, now, now).run();
  return { item: await itemById(db, userId, id), uploadURL: upload.uploadURL };
}

/** The browser finished sending the file: Stream is processing it now. */
export async function finishUpload(db: D1Database, stream: StreamConfig | null, userId: string, id: string, now = Date.now()) {
  const row = await getRow(db, userId, id);
  if (row.kind !== "upload") throw new ApplicationError("That isn’t an upload", 400);
  if (row.stream_status === "uploading") {
    await db.prepare("UPDATE creator_portfolio_items SET stream_status='processing', updated_at=? WHERE id=?").bind(now, id).run();
  }
  if (stream) await refreshUploads(db, stream, userId, now);
  return itemById(db, userId, id);
}

/**
 * Asks Stream about this creator's unfinished uploads and records what it says. Uploads that never arrived are
 * dropped after a day; videos Stream couldn't process are marked failed.
 */
export async function refreshUploads(db: D1Database, stream: StreamConfig, userId: string, now = Date.now()) {
  const rows = (await db.prepare("SELECT * FROM creator_portfolio_items WHERE user_id=? AND kind='upload' AND stream_status IN ('uploading', 'processing')").bind(userId).all<Row>()).results;
  for (const row of rows) {
    try {
      const video = await getStreamVideo(stream, row.stream_id!);
      if (video.readyToStream || video.state === "ready") {
        if (video.duration !== null && video.duration > PORTFOLIO_LIMITS.maxDurationSeconds + 1) {
          await db.prepare("UPDATE creator_portfolio_items SET stream_status='failed', duration_s=?, updated_at=? WHERE id=?").bind(video.duration, now, row.id).run();
        } else {
          await db.prepare("UPDATE creator_portfolio_items SET stream_status='ready', duration_s=COALESCE(?, duration_s), updated_at=? WHERE id=?").bind(video.duration, now, row.id).run();
        }
      } else if (video.state === "error") {
        await db.prepare("UPDATE creator_portfolio_items SET stream_status='failed', updated_at=? WHERE id=?").bind(now, row.id).run();
      } else if (row.stream_status === "uploading" && video.state !== "pendingupload") {
        await db.prepare("UPDATE creator_portfolio_items SET stream_status='processing', updated_at=? WHERE id=?").bind(now, row.id).run();
      } else if (row.stream_status === "uploading" && now - row.created_at > 86_400_000) {
        await deleteStreamVideo(stream, row.stream_id!).catch(() => undefined);
        await db.prepare("DELETE FROM creator_portfolio_items WHERE id=?").bind(row.id).run();
      }
    } catch (error) { console.error("Stream status check failed", row.stream_id, error); }
  }
}

/** Moderation: hide an item everywhere (its owner sees the note) or show it again. */
export async function setItemHidden(db: D1Database, id: string, hidden: boolean, note: string | null, now = Date.now()) {
  const row = await db.prepare("SELECT user_id, title FROM creator_portfolio_items WHERE id=?").bind(id).first<{ user_id: string; title: string }>();
  if (!row) throw new ApplicationError("Video not found", 404);
  await db.prepare("UPDATE creator_portfolio_items SET hidden_at=?, hidden_note=?, updated_at=? WHERE id=?").bind(hidden ? now : null, hidden ? note : null, now, id).run();
  return row;
}

/** Serves a stored link thumbnail. */
export async function servePortfolioMedia(bucket: R2Bucket, file: string) {
  if (!MEDIA_FILE.test(file)) return new Response("Not found", { status: 404 });
  const object = await bucket.get(`portfolio-media/${file}`);
  if (!object) return new Response("Not found", { status: 404 });
  return new Response(object.body as unknown as BodyInit, { headers: {
    "Content-Type": IMAGE_TYPES[file.split(".")[1] as Ext], "Cache-Control": "public, max-age=86400", "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'", "Content-Disposition": "inline",
  } });
}
