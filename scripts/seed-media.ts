// Seed images for scripts/seed-local.ts: company logos, creator profile photos and headers, and portfolio thumbnails.
// The photos are Unsplash photos, fetched by id from Lorem Picsum (https://picsum.photos), which serves them cropped
// to size. Unsplash License: free to use, no attribution required. Credits are written to .wrangler/seed-media/CREDITS.md.
// Downloads are cached in .wrangler/seed-media/cache, so a re-seed works offline once it has run.
// File names are derived from the slot and photo id, so a re-seed overwrites the same R2 objects instead of piling up.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import sharp from "sharp";

export type SeedImage = { key: string; file: string; bytes: Buffer; contentType: string; credit: string };

const CACHE = ".wrangler/seed-media/cache";
type Photo = { id: number; author: string; url: string };

async function info(id: number): Promise<Photo> {
  const path = `${CACHE}/${id}.json`;
  if (existsSync(path)) return JSON.parse(readFileSync(path, "utf8"));
  const response = await fetch(`https://picsum.photos/id/${id}/info`);
  if (!response.ok) throw new Error(`picsum photo ${id}: HTTP ${response.status}`);
  const data = await response.json() as { author: string; url: string };
  const photo = { id, author: data.author, url: data.url };
  writeFileSync(path, JSON.stringify(photo));
  return photo;
}

async function download(id: number, width: number, height: number) {
  const path = `${CACHE}/${id}-${width}x${height}.jpg`;
  if (existsSync(path)) return readFileSync(path);
  const response = await fetch(`https://picsum.photos/id/${id}/${width}/${height}`);
  if (!response.ok) throw new Error(`picsum photo ${id} at ${width}x${height}: HTTP ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  writeFileSync(path, bytes);
  return bytes;
}

async function image(prefix: string, slot: string, id: number, width: number, height: number): Promise<SeedImage> {
  mkdirSync(CACHE, { recursive: true });
  const [photo, raw] = await Promise.all([info(id), download(id, width, height)]);
  // Re-encode: drops any metadata, as the app does for uploads, and makes sure the size is exact.
  const bytes = await sharp(raw).resize(width, height, { fit: "cover" }).jpeg({ quality: 82, mozjpeg: true }).toBuffer();
  const file = `${createHash("md5").update(`ugc-seed:${prefix}/${slot}/${id}`).digest("hex")}.jpg`;
  return { key: `${prefix}/${file}`, file, bytes, contentType: "image/jpeg", credit: `${prefix}/${slot}: photo by ${photo.author}, ${photo.url}` };
}

/** A square company logo. */
export const logo = (company: string, id: number) => image("company-logos", company, id, 256, 256);
/** A square profile photo. */
export const photo = (person: string, id: number) => image("profile-media", `photo/${person}`, id, 480, 480);
/** A profile header (3:1). */
export const header = (person: string, id: number) => image("profile-media", `header/${person}`, id, 1500, 500);
/** A video thumbnail, vertical (9:16) or wide (16:9). */
export const thumbnail = (item: string, id: number, vertical = true) => image("portfolio-media", item, id, vertical ? 540 : 960, vertical ? 960 : 540);

export function writeCredits(images: SeedImage[]) {
  const lines = [...new Set(images.map(made => `- ${made.credit}`))].sort();
  writeFileSync(".wrangler/seed-media/CREDITS.md", `# Seed image credits\n\nUnsplash photos via Lorem Picsum, under the Unsplash License.\n\n${lines.join("\n")}\n`);
}
