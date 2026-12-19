import * as z from "zod";
import type { D1Database } from "@/cloudflare-env";
import { safeLink } from "./model";
import { RATE_VISIBILITY, ratesInputSchema, ratesSchema } from "./rates";
import { ApplicationError } from "./applications";
import { PUBLIC_CREATOR } from "./public-creator-sql";
import { readProfile } from "./profile-read";
export { linkHandle } from "./link-handle";
const short = (max: number) => z.string().trim().max(max);
const link = short(2000).refine(value => !value || Boolean(safeLink(value)), "Use a full HTTP or HTTPS link");
export const creatorProfileSchema = z.object({
  name: short(100).min(1, "Enter your name"),
  headline: short(160).min(1, "Add a headline"),
  bio: short(2000).min(20, "Tell brands a little about your work (at least 20 characters)"),
  location: short(160), niches: short(300), availability: short(300),
  instagram: link, tiktok: link, youtube: link, portfolio: link,
  // Starting rates (lib/job-board/rates.ts). Saved from the portfolio page; the profile editor leaves them as they are.
  rates: ratesSchema.optional(), ratesVisibility: z.enum(RATE_VISIBILITY).optional(),
}).refine(value => Boolean(value.instagram || value.tiktok || value.youtube || value.portfolio), "Add at least one social or portfolio link");
export type CreatorProfile = z.infer<typeof creatorProfileSchema>;
export function generateProfile(input: { name: string; brief: string; niches: string; location: string }): Pick<CreatorProfile, "headline" | "bio"> {
  // Niches are a comma list ("Fashion, try-on hauls"), shown in their own field. The headline names only the
  // first one, so it reads as a title ("Fashion UGC creator"), and the bio doesn't repeat them.
  const first = input.niches.split(",").map(niche => niche.trim()).find(Boolean) || "";
  const where = input.location.trim() ? ` based in ${input.location.trim()}` : "";
  return {
    headline: `${first ? `${first} UGC creator` : "UGC creator"}${where}`.slice(0, 160),
    // Use only the creator's supplied facts, without inventing experience or metrics.
    bio: [`I’m ${input.name.trim() || "a creator"}, a UGC creator${where}.`, input.brief.trim()].filter(Boolean).join("\n\n").slice(0, 2000),
  };
}
/** Which profile field a work link belongs in, by its host; anything else is a portfolio. */
export function linkField(url: string): "instagram" | "tiktok" | "youtube" | "portfolio" {
  let host = "";
  try { host = new URL(url).hostname.toLowerCase().replace(/^(www|m)\./, ""); } catch { /* Not a URL: validation reports it. */ }
  if (host === "instagram.com") return "instagram";
  if (host === "tiktok.com" || host.endsWith(".tiktok.com")) return "tiktok";
  if (host === "youtube.com" || host === "youtu.be") return "youtube";
  return "portfolio";
}

/**
 * The profile a creator without one fills in on the apply page: name, one work link and optional niches. The
 * headline and bio come from generateProfile, so nothing is invented; they can expand it on /apply-profile later.
 * A link typed without a scheme ("tiktok.com/@maya") gets https:// so it passes the link rule.
 */
export function starterProfile(input: { name: string; link: string; niches: string }): CreatorProfile {
  const raw = input.link.trim();
  const link = raw && !/^[a-z][a-z0-9+.-]*:/i.test(raw) ? `https://${raw.replace(/^\/+/, "")}` : raw;
  const profile: CreatorProfile = { name: input.name.trim(), headline: "", bio: "", location: "", niches: input.niches.trim(), availability: "", instagram: "", tiktok: "", youtube: "", portfolio: "" };
  if (link) profile[linkField(link)] = link;
  return { ...profile, ...generateProfile({ name: profile.name, brief: "", niches: profile.niches, location: "" }) };
}

export async function getCreatorProfile(db: D1Database, userId: string) {
  const row = await db.prepare("SELECT profile_json, share_id, searchable, public_slug, invites_off FROM board_creator_profiles WHERE user_id=?").bind(userId)
    .first<{ profile_json: string; share_id: string; searchable: number; public_slug: string | null; invites_off: number }>();
  const profile = readProfile(row?.profile_json);
  return row && profile ? { profile, shareId: row.share_id, searchable: row.searchable === 1, publicSlug: row.public_slug, invitesOff: row.invites_off === 1 } : null;
}

/** A readable, unique public URL part: the creator's name plus a short random suffix, e.g. "maya-lopez-4k9x2a". */
export function publicSlug(name: string, random = () => crypto.randomUUID().replace(/-/g, "").slice(0, 6)) {
  const base = name.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/, "");
  return `${base || "creator"}-${random()}`;
}

const searchableInput = z.object({ searchable: z.boolean().optional(), invitesOff: z.boolean().optional() });

/** Saves the profile. "searchable" is the opt-in to the public directory and search engines; omitted, it stays as it was. */
export async function saveCreatorProfile(db: D1Database, userId: string, input: unknown) {
  const profile = creatorProfileSchema.parse(input);
  const { searchable, invitesOff } = searchableInput.parse(input);
  const now = new Date().toISOString();
  if (profile.rates === undefined) {
    const previous = await getCreatorProfile(db, userId);
    if (previous?.profile.rates) { profile.rates = previous.profile.rates; profile.ratesVisibility = previous.profile.ratesVisibility; }
  }
  // created_at is set by the first save only (the showcase nudge counts from it).
  await db.prepare(`INSERT INTO board_creator_profiles (user_id, share_id, profile_json, updated_at, created_at) VALUES (?1, ?2, ?3, ?4, ?4)
    ON CONFLICT(user_id) DO UPDATE SET profile_json=excluded.profile_json, updated_at=excluded.updated_at`)
    .bind(userId, crypto.randomUUID(), JSON.stringify(profile), now).run();
  if (searchable !== undefined) {
    await db.prepare(`UPDATE board_creator_profiles SET public_slug=COALESCE(public_slug, ?),
      searchable_changed_at=CASE WHEN searchable=? THEN searchable_changed_at ELSE ? END, searchable=? WHERE user_id=?`)
      .bind(publicSlug(profile.name), searchable ? 1 : 0, now, searchable ? 1 : 0, userId).run();
  }
  if (invitesOff !== undefined) await db.prepare("UPDATE board_creator_profiles SET invites_off=? WHERE user_id=?").bind(invitesOff ? 1 : 0, userId).run();
  return (await getCreatorProfile(db, userId))!;
}

/** Lists or unlists a saved profile in the directory without touching the rest of it. Null when there is no profile. */
export async function setListed(db: D1Database, userId: string, listed: boolean) {
  const saved = await getCreatorProfile(db, userId);
  if (!saved) return null;
  await db.prepare(`UPDATE board_creator_profiles SET public_slug=COALESCE(public_slug, ?),
    searchable_changed_at=CASE WHEN searchable=? THEN searchable_changed_at ELSE ? END, searchable=? WHERE user_id=?`)
    .bind(publicSlug(saved.profile.name), listed ? 1 : 0, new Date().toISOString(), listed ? 1 : 0, userId).run();
  return (await getCreatorProfile(db, userId))!;
}

/** A profile that is public in search: opted in, with an active account. Suspended or deleted accounts never show. */
/** Creators who opted in to the public directory, with an active account. Shared by every public listing of creators. */
export { PUBLIC_CREATOR };

export async function publicCreator(db: D1Database, slug: string) {
  if (!/^[a-z0-9-]{1,60}$/.test(slug)) return null;
  const row = await db.prepare(`SELECT p.user_id, p.profile_json, p.public_slug, p.updated_at ${PUBLIC_CREATOR} AND p.public_slug=?`).bind(slug)
    .first<{ user_id: string; profile_json: string; public_slug: string; updated_at: string }>();
  // userId is for server-side lookups (the creator's space); pages must not render it.
  const profile = readProfile(row?.profile_json);
  return row && profile ? { profile, slug: row.public_slug, updatedAt: row.updated_at, userId: row.user_id } : null;
}

export async function listPublicCreators(db: D1Database, limit = 500) {
  const rows = await db.prepare(`SELECT p.user_id, p.profile_json, p.public_slug, p.updated_at ${PUBLIC_CREATOR} ORDER BY p.updated_at DESC LIMIT ?`).bind(limit)
    .all<{ user_id: string; profile_json: string; public_slug: string; updated_at: string }>();
  return rows.results.flatMap(row => {
    const profile = readProfile(row.profile_json);
    // A slug publicCreator would refuse is left out: its page would 404.
    return profile && /^[a-z0-9-]{1,60}$/.test(row.public_slug) ? [{ profile, slug: row.public_slug, updatedAt: row.updated_at, userId: row.user_id }] : [];
  });
}

/** Saves the creator's rates and who sees them into their saved profile. Applications already sent keep theirs. */
export async function saveCreatorRates(db: D1Database, userId: string, input: unknown) {
  const { rates, visibility } = ratesInputSchema.parse(input);
  const saved = await getCreatorProfile(db, userId);
  if (!saved) throw new ApplicationError("Save your creator profile before adding rates", 409);
  const profile = { ...saved.profile, rates, ratesVisibility: visibility };
  await db.prepare("UPDATE board_creator_profiles SET profile_json=?, updated_at=? WHERE user_id=?").bind(JSON.stringify(profile), new Date().toISOString(), userId).run();
  return { rates, visibility };
}

/** The rates a reader may see (in ./rates-shared, so the public Worker can use it without zod). */
export { visibleRates } from "./rates-shared";
