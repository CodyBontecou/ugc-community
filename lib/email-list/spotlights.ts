import { z } from "zod";
import type { D1Database } from "@/cloudflare-env";
import { PUBLIC_CREATOR, creatorProfileSchema } from "@/lib/job-board/profiles";

import { SPOTLIGHT_BLURB_MAX } from "./spotlight-terms";
export { SPOTLIGHT_BLURB_MAX };
export const spotlightInputSchema = z.object({
  edition: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a Monday"),
  slug: z.string().regex(/^[a-z0-9-]{1,60}$/, "Pick a creator from the directory"),
  blurb: z.string().trim().min(20, "Write at least a sentence about them (20 characters)").max(SPOTLIGHT_BLURB_MAX, `Keep it under ${SPOTLIGHT_BLURB_MAX} characters`),
  // The creator agreed to be featured (asked by email or DM). Required: being listed in the directory isn't consent to be emailed about.
  consented: z.literal(true, "Confirm the creator agreed to be featured"),
}).strict();

export class SpotlightError extends Error {}

export function isMonday(edition: string) {
  const date = new Date(`${edition}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === edition && date.getUTCDay() === 1;
}

/** Creators an admin can spotlight: the public directory, newest first. */
export async function spotlightCandidates(db: D1Database, limit = 200) {
  const { results } = await db.prepare(`SELECT p.profile_json, p.public_slug ${PUBLIC_CREATOR} ORDER BY p.updated_at DESC LIMIT ?`).bind(limit)
    .all<{ profile_json: string; public_slug: string }>();
  return results.flatMap(row => {
    const profile = creatorProfileSchema.safeParse(JSON.parse(row.profile_json));
    return profile.success ? [{ slug: row.public_slug, name: profile.data.name, niches: profile.data.niches }] : [];
  });
}

/** Saved spotlights from `from` on, with whether the creator is still listed (an unlisted one is left out of the email). */
export async function upcomingSpotlights(db: D1Database, from: string) {
  const { results } = await db.prepare(`SELECT s.edition, s.blurb, s.consented_at, p.public_slug, p.profile_json,
      (p.searchable=1 AND p.public_slug IS NOT NULL AND u.status='active') AS listed
    FROM email_spotlights s LEFT JOIN board_creator_profiles p ON p.user_id=s.creator_user_id LEFT JOIN users u ON u.id=s.creator_user_id
    WHERE s.edition>=? ORDER BY s.edition`).bind(from)
    .all<{ edition: string; blurb: string; consented_at: string; public_slug: string | null; profile_json: string | null; listed: number | null }>();
  return results.map(row => {
    const profile = row.profile_json ? creatorProfileSchema.safeParse(JSON.parse(row.profile_json)) : null;
    return { edition: row.edition, blurb: row.blurb, consentedAt: row.consented_at, slug: row.public_slug, name: profile?.success ? profile.data.name : "Removed creator", listed: row.listed === 1 };
  });
}

export async function saveSpotlight(db: D1Database, input: unknown, adminEmail: string, now = new Date()) {
  const value = spotlightInputSchema.parse(input);
  if (!isMonday(value.edition)) throw new SpotlightError("Spotlights go out on Mondays: pick a Monday");
  if (value.edition < now.toISOString().slice(0, 10)) throw new SpotlightError("That Monday has passed");
  const creator = await db.prepare(`SELECT p.user_id ${PUBLIC_CREATOR} AND p.public_slug=?`).bind(value.slug).first<{ user_id: string }>();
  if (!creator) throw new SpotlightError("That creator isn't listed in the directory");
  const at = now.toISOString();
  await db.prepare(`INSERT INTO email_spotlights (edition, creator_user_id, blurb, consented_at, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(edition) DO UPDATE SET creator_user_id=excluded.creator_user_id, blurb=excluded.blurb, consented_at=excluded.consented_at, created_by=excluded.created_by, created_at=excluded.created_at`)
    .bind(value.edition, creator.user_id, value.blurb, at, adminEmail, at).run();
  return value.edition;
}

export async function removeSpotlight(db: D1Database, edition: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(edition)) throw new SpotlightError("Pick a Monday");
  await db.prepare("DELETE FROM email_spotlights WHERE edition=?").bind(edition).run();
}
