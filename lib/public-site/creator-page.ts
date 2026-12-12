import type { D1Database } from "@/cloudflare-env";
import type { CreatorProfile } from "../job-board/profiles";
import type { PublicCreatorPage } from "@/components/job-board/creator-public-page";
import { safeLink } from "../job-board/display";
import { brandFromRow, type BrandRow } from "../job-board/profile-brand-shared";
import { PUBLIC_CREATOR } from "../job-board/public-creator-sql";
import { profileCommunity } from "../job-board/profile-community";
import { RATE_FIELDS, RATE_VISIBILITY, type Rates, type RateVisibility } from "../job-board/rates-shared";

/**
 * A creator profile for the public Worker: the data the Next page (app/ugc-creators/[slug]/page.tsx) loads, without
 * zod, which would push the Worker past its 1 MiB limit (scripts/verify-public-worker-build.mjs). profile_json was
 * validated when saved, so it is read leniently here; links are re-checked to be http(s).
 *
 * Null hands the page to Next: unknown or unlisted creators (its 404), unreadable profiles, and creators with a custom
 * space or a shared calendar, whose sandboxed frame and calendar chip only the Next page renders.
 */
interface Row extends BrandRow { user_id: string; profile_json: string; public_slug: string; updated_at: string; next_only: number }

const text = (value: unknown) => typeof value === "string" ? value.trim() : "";
const link = (value: unknown) => safeLink(text(value)) ? text(value) : "";

export function readProfile(json: string): CreatorProfile | null {
  let raw: Record<string, unknown>;
  try { raw = JSON.parse(json); } catch { return null; }
  if (!raw || typeof raw !== "object" || !text(raw.name)) return null;
  const profile: CreatorProfile = {
    name: text(raw.name), headline: text(raw.headline), bio: text(raw.bio), location: text(raw.location), niches: text(raw.niches), availability: text(raw.availability),
    instagram: link(raw.instagram), tiktok: link(raw.tiktok), youtube: link(raw.youtube), portfolio: link(raw.portfolio),
  };
  if (raw.rates && typeof raw.rates === "object") {
    const source = raw.rates as Record<string, unknown>, rates: Rates = {};
    for (const { key } of RATE_FIELDS) { const value = source[key]; if (typeof value === "number" && Number.isInteger(value) && value > 0) rates[key] = value; }
    profile.rates = rates;
  }
  if ((RATE_VISIBILITY as readonly unknown[]).includes(raw.ratesVisibility)) profile.ratesVisibility = raw.ratesVisibility as RateVisibility;
  return profile;
}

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
