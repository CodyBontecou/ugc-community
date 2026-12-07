import { z } from "zod";
import type { D1Database, R2Bucket } from "@/cloudflare-env";
import { ApplicationError } from "./applications";
import { IMAGE_TYPES, detectImage, getImage, stripImageMetadata, videoDetails } from "./space-media";
import { parseVideoUrl } from "./space-video";
import {
  PLATFORM_LABELS, PORTFOLIO_FORMATS, PORTFOLIO_LIMITS, type PortfolioFormat, type PortfolioItem, type PublicPortfolioItem,
} from "./portfolio-shared";

/**
 * Creator portfolios (docs/specs/phase-1-portfolio-and-verified-work.md, A1): up to 24 video links (TikTok, Instagram,
 * YouTube, Vimeo). The platform's thumbnail is stored in CREATOR_MEDIA under portfolio-media/. Public pages show only
 * items that aren't hidden by moderation. Uploads (A1b) are paused: the table's kind/stream columns are unused.
 */

interface Row {
  id: string; user_id: string; url: string; platform: string; media_file: string | null;
  title: string; formats_json: string; made_for: string | null; featured: number; position: number;
  hidden_at: number | null; hidden_note: string | null; created_at: number; updated_at: number;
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
export const itemUpdateSchema = z.object({
  title: titleSchema.min(1, "Give the video a title").optional(),
  formats: formatsSchema.optional(),
  madeFor: madeForSchema.optional(),
  featured: z.boolean().optional(),
});

const parseFormats = (json: string): PortfolioFormat[] => {
  try { return (JSON.parse(json) as string[]).filter((format): format is PortfolioFormat => (PORTFOLIO_FORMATS as readonly string[]).includes(format)); } catch { return []; }
};
const thumbnailOf = (row: Row) => row.media_file ? `/portfolio-media/${row.media_file}` : null;

const toItem = (row: Row): PortfolioItem => ({
  id: row.id, url: row.url, platform: row.platform, thumbnail: thumbnailOf(row), title: row.title, formats: parseFormats(row.formats_json),
  madeFor: row.made_for, featured: Boolean(row.featured), position: row.position, hidden: row.hidden_at !== null, hiddenNote: row.hidden_note,
  verifiedCompany: row.verified_company ?? null,
});

const toPublic = (row: Row): PublicPortfolioItem => ({
  id: row.id, url: row.url, platformLabel: PLATFORM_LABELS[row.platform] ?? "Video", thumbnail: thumbnailOf(row),
  title: row.title, formats: parseFormats(row.formats_json), madeFor: row.made_for, featured: Boolean(row.featured),
  verifiedCompany: row.verified_company ?? null,
});

// A confirmed job shown on the profile can point at one item; the brand's name shows only if they allowed it.
const SELECT = `SELECT i.*, (SELECT CASE WHEN c.show_company=1 THEN c.company ELSE 'A brand' END FROM board_collabs c
  WHERE c.portfolio_item_id=i.id AND c.user_id=i.user_id AND c.status='confirmed' AND c.hidden_by_creator=0 LIMIT 1) AS verified_company
  FROM creator_portfolio_items i`;

export async function listPortfolio(db: D1Database, userId: string) {
  const rows = (await db.prepare(`${SELECT} WHERE i.user_id=? AND i.kind='link' ORDER BY i.position, i.created_at`).bind(userId).all<Row>()).results;
  return rows.map(toItem);
}

/** Items shown on public pages: links not hidden by moderation. */
export const PUBLIC_ITEM = "i.hidden_at IS NULL AND i.kind='link'";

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
  return (await db.prepare(`SELECT COUNT(*) AS total, SUM(featured) AS featured, COALESCE(MAX(position), -1) AS last FROM creator_portfolio_items WHERE user_id=?`).bind(userId)
    .first<{ total: number; featured: number | null; last: number }>()) ?? { total: 0, featured: 0, last: -1 };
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
      ? "File-sharing links can’t be shown on profiles. Post the video on TikTok, Instagram, YouTube or Vimeo and add that link."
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

/** Deletes an item and its stored thumbnail. A confirmed job that pointed at it keeps its record. */
export async function deleteItem(db: D1Database, bucket: R2Bucket, userId: string, id: string) {
  const row = await getRow(db, userId, id);
  if (row.media_file && MEDIA_FILE.test(row.media_file)) await bucket.delete(`portfolio-media/${row.media_file}`);
  await db.batch([
    db.prepare("DELETE FROM creator_portfolio_items WHERE id=? AND user_id=?").bind(id, userId),
    db.prepare("UPDATE board_collabs SET portfolio_item_id=NULL WHERE portfolio_item_id=? AND user_id=?").bind(id, userId),
  ]);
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
