import type { D1Database } from "@/cloudflare-env";
import { brandFromRow, type BrandRow, type PublicBrand } from "../job-board/profile-brand-shared";
import { PUBLIC_CREATOR } from "../job-board/public-creator-sql";
import { readProfile } from "../job-board/profile-read";

/**
 * The homepage's Creators view, for the public Worker. One query: listed creators with their brand kit and verified-job
 * count, most verified first, then most recently updated ("recent" skips the verified part). Profiles are read with the zod-free shared reader
 * (lib/job-board/profile-read.ts); zod would double the Worker past its 1 MiB limit.
 */
export const HOME_CREATOR_LIMIT = 100;

export interface HomeCreator {
  slug: string; updatedAt: string; brand: PublicBrand; verified: number;
  profile: { name: string; headline: string; niches: string; location: string; tiktok: string; instagram: string; youtube: string };
}
interface Row extends BrandRow { profile_json: string; public_slug: string; updated_at: string; verified: number; total: number }

export async function homeCreators(db: D1Database, limit = HOME_CREATOR_LIMIT, order: "verified" | "recent" = "verified") {
  const { results } = await db.prepare(`SELECT p.profile_json, p.public_slug, p.updated_at, p.photo_file, p.header_file, p.accent, p.photo_hidden_at, p.header_hidden_at,
      (SELECT COUNT(*) FROM board_collabs c WHERE c.user_id=p.user_id AND c.status='confirmed' AND c.hidden_by_creator=0) AS verified, COUNT(*) OVER () AS total
    ${PUBLIC_CREATOR} ORDER BY ${order === "recent" ? "" : "verified DESC, "}p.updated_at DESC LIMIT ?`).bind(limit).all<Row>();
  const creators: HomeCreator[] = [];
  for (const row of results) {
    const profile = readProfile(row.profile_json);
    if (!profile) continue;
    creators.push({
      slug: row.public_slug, updatedAt: row.updated_at, brand: brandFromRow(row), verified: row.verified,
      profile: { name: profile.name, headline: profile.headline, niches: profile.niches, location: profile.location, tiktok: profile.tiktok, instagram: profile.instagram, youtube: profile.youtube },
    });
  }
  const recent = [...creators].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 4);
  return { creators, recent, total: results[0]?.total ?? 0 };
}
