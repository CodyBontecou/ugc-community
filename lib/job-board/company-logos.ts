import type { D1Database, R2Bucket } from "@/cloudflare-env";
import { ApplicationError } from "./applications";
import { companySlug } from "./companies";
import { detectImage, stripImageMetadata } from "./space-media";
import { LOGO_FILE } from "./company-logo-path";

export { LOGO_FILE, companyLogoPath } from "./company-logo-path";

/**
 * Company logos: a square image a brand adds when it posts a job, shown next to its name on the job page, the feed
 * and its company page. Stored in the CREATOR_MEDIA R2 bucket under company-logos/ and served at /company-logos/<file>.
 * - No extra moderation queue: a logo is part of the listing, and listings are reviewed before they are published.
 * - PNG, JPEG and WebP only, by the file's bytes (no SVG, which can carry script; no GIF, logos don't animate).
 * - Metadata is stripped before storing, as for creator images.
 * - A listing may only use a logo its own poster uploaded (board_company_logos records the uploader).
 */

export const LOGO_LIMITS = { maxBytes: 1024 * 1024, perDay: 20 } as const;
const LOGO_TYPES = ["png", "jpg", "webp"] as const;
const CONTENT_TYPES = { png: "image/png", jpg: "image/jpeg", webp: "image/webp" } as const;
type LogoType = (typeof LOGO_TYPES)[number];

/** Stores an uploaded logo for this account and returns its file name. */
export async function uploadCompanyLogo(db: D1Database, bucket: R2Bucket, userId: string, bytes: Uint8Array, now = Date.now()) {
  if (bytes.length > LOGO_LIMITS.maxBytes) throw new ApplicationError("Logos can be up to 1 MB", 413);
  const type = detectImage(bytes);
  if (!type || !(LOGO_TYPES as readonly string[]).includes(type)) throw new ApplicationError("Use a PNG, JPEG or WebP image", 415);
  const recent = await db.prepare("SELECT COUNT(*) AS n FROM board_company_logos WHERE user_id=? AND created_at>?").bind(userId, now - 86_400_000).first<{ n: number }>();
  if ((recent?.n ?? 0) >= LOGO_LIMITS.perDay) throw new ApplicationError("You've uploaded a lot of logos today. Try again tomorrow.", 429);
  const clean = stripImageMetadata(bytes, type);
  const file = `${crypto.randomUUID().replace(/-/g, "")}.${type}`;
  await bucket.put(`company-logos/${file}`, clean, { httpMetadata: { contentType: CONTENT_TYPES[type as LogoType], cacheControl: "public, max-age=604800, immutable" } });
  await db.prepare("INSERT INTO board_company_logos (file, user_id, size, created_at) VALUES (?, ?, ?, ?)").bind(file, userId, clean.length, now).run();
  return file;
}

/** Whether this account uploaded this logo. */
export async function ownsCompanyLogo(db: D1Database, userId: string, file: string) {
  if (!LOGO_FILE.test(file)) return false;
  return Boolean(await db.prepare("SELECT 1 FROM board_company_logos WHERE file=? AND user_id=?").bind(file, userId).first());
}

/** The logo on this account's latest listing for the same company, to prefill the next one. */
export async function lastCompanyLogo(db: D1Database, userId: string, company: string) {
  const slug = companySlug(company);
  if (!slug) return null;
  const row = await db.prepare(`SELECT company_logo FROM board_jobs WHERE submitter_user_id=? AND company_slug=? AND company_logo IS NOT NULL
    ORDER BY created_at DESC LIMIT 1`).bind(userId, slug).first<{ company_logo: string }>();
  return row && LOGO_FILE.test(row.company_logo) ? row.company_logo : null;
}

/**
 * An admin removed this logo from a listing (wrong brand, offensive or unreadable). Takes it off every listing that
 * uses it, forgets the upload so no listing can attach it again, and deletes the file, so its URL stops working.
 */
export async function withdrawCompanyLogo(db: D1Database, bucket: R2Bucket, file: string) {
  if (!LOGO_FILE.test(file)) return;
  await db.batch([
    db.prepare("UPDATE board_jobs SET company_logo=NULL WHERE company_logo=?").bind(file),
    db.prepare("DELETE FROM board_company_logos WHERE file=?").bind(file),
  ]);
  await bucket.delete(`company-logos/${file}`);
}

/** Serves one logo. File names are random and never reused, so the response can be cached for a week. */
export async function serveCompanyLogo(bucket: R2Bucket, file: string) {
  if (!LOGO_FILE.test(file)) return new Response("Not found", { status: 404 });
  const object = await bucket.get(`company-logos/${file}`);
  if (!object) return new Response("Not found", { status: 404 });
  return new Response(object.body as unknown as BodyInit, { headers: {
    "Content-Type": CONTENT_TYPES[file.split(".")[1] as LogoType], "Cache-Control": "public, max-age=604800, immutable", "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'", "Content-Disposition": "inline",
  } });
}
