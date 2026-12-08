import type { D1Database } from "@/cloudflare-env";
import { safeLink } from "../job-board/display";
import { brandFromRow, type BrandRow, type PublicBrand } from "../job-board/profile-brand-shared";
import { PUBLIC_CREATOR } from "../job-board/public-creator-sql";

/**
 * The homepage's Creators view, for the public Worker. One query: listed creators with their brand kit and verified-job
 * count, most verified first, then most recently updated. Deliberately free of profiles.ts and zod, which would double
 * the Worker past its 1 MiB limit (scripts/verify-public-worker-build.mjs): profile_json was validated when saved, so
 * it is read leniently here, and links are re-checked to be http(s).
 */
export const HOME_CREATOR_LIMIT = 100;

export interface HomeCreator {
  slug: string; updatedAt: string; brand: PublicBrand; verified: number;
  profile: { name: string; headline: string; niches: string; location: string; tiktok: string; instagram: string; youtube: string };
}
interface Row extends BrandRow { profile_json: string; public_slug: string; updated_at: string; verified: number; total: number }

const text = (value: unknown) => typeof value === "string" ? value : "";
const link = (value: unknown) => safeLink(text(value)) ?? "";

export async function homeCreators(db: D1Database, limit = HOME_CREATOR_LIMIT) {
  const { results } = await db.prepare(`SELECT p.profile_json, p.public_slug, p.updated_at, p.photo_file, p.header_file, p.accent, p.photo_hidden_at, p.header_hidden_at,
      (SELECT COUNT(*) FROM board_collabs c WHERE c.user_id=p.user_id AND c.status='confirmed' AND c.hidden_by_creator=0) AS verified, COUNT(*) OVER () AS total
    ${PUBLIC_CREATOR} ORDER BY verified DESC, p.updated_at DESC LIMIT ?`).bind(limit).all<Row>();
  const creators: HomeCreator[] = [];
  for (const row of results) {
    let json: Record<string, unknown>;
    try { json = JSON.parse(row.profile_json); } catch { continue; }
    if (!text(json.name)) continue;
    creators.push({
      slug: row.public_slug, updatedAt: row.updated_at, brand: brandFromRow(row), verified: row.verified,
      profile: { name: text(json.name), headline: text(json.headline), niches: text(json.niches), location: text(json.location), tiktok: link(json.tiktok), instagram: link(json.instagram), youtube: link(json.youtube) },
    });
  }
  const recent = [...creators].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 4);
  return { creators, recent, total: results[0]?.total ?? 0 };
}
