import type { D1Database } from "@/cloudflare-env";
import type { PublicCreatorPage } from "@/components/job-board/creator-public-page";
import { brandFromRow, type BrandRow } from "../job-board/profile-brand-shared";
import { PUBLIC_CREATOR } from "../job-board/public-creator-sql";
import { profileCommunity } from "../job-board/profile-community";
import { readProfile } from "../job-board/profile-read";

/**
 * A creator profile for the public Worker: the data the Next page (app/ugc-creators/[slug]/page.tsx) loads, in one
 * query. The profile is read with the same zod-free reader as every other page (lib/job-board/profile-read.ts).
 *
 * Null hands the page to Next: unknown or unlisted creators (its 404), unreadable profiles, and creators with a custom
 * space or a shared calendar, whose sandboxed frame and calendar chip only the Next page renders.
 */
interface Row extends BrandRow { user_id: string; profile_json: string; public_slug: string; updated_at: string; next_only: number }

export async function publicCreatorPage(db: D1Database, slug: string): Promise<PublicCreatorPage | null> {
  if (!/^[a-z0-9-]{1,60}$/.test(slug)) return null;
  const row = await db.prepare(`SELECT p.user_id, p.profile_json, p.public_slug, p.updated_at, p.photo_file, p.header_file, p.accent, p.photo_hidden_at, p.header_hidden_at,
      (EXISTS (SELECT 1 FROM creator_spaces s WHERE s.user_id=p.user_id AND s.enabled=1) OR EXISTS (SELECT 1 FROM board_creator_availability a WHERE a.user_id=p.user_id AND a.shared=1)) AS next_only
    ${PUBLIC_CREATOR} AND p.public_slug=?`).bind(slug).first<Row>();
  if (!row || row.next_only) return null;
  const profile = readProfile(row.profile_json);
  if (!profile) return null;
  return {
    creator: { profile, slug: row.public_slug, updatedAt: row.updated_at },
    brand: brandFromRow(row),
    community: await profileCommunity(db, row.user_id, profile, "public"),
    calendar: null,
  };
}
