import type { CreatorProfile } from "./profiles";
import { safeLink } from "./display";
import { RATE_FIELDS, RATE_VISIBILITY, type Rates, type RateVisibility } from "./rates-shared";

/**
 * Reads a saved profile_json: the one reader for every page, email and Worker that shows a profile.
 *
 * creatorProfileSchema (./profiles) validates a profile when it is saved or sent with an application; reading it back
 * doesn't validate again. This reader is zod-free, so the public Worker can use it and stay under its 1 MiB limit
 * (scripts/verify-public-worker-build.mjs). It is lenient: strings are trimmed, a link that isn't http(s) comes back
 * blank, rates keep only positive whole numbers (or null, a cleared rate). Null when the JSON is unreadable or has no name.
 */
export function readProfile(json: string | null | undefined): CreatorProfile | null {
  let raw: unknown;
  try { raw = JSON.parse(json ?? ""); } catch { return null; }
  if (!raw || typeof raw !== "object") return null;
  const source = raw as Record<string, unknown>;
  const name = text(source.name);
  if (!name) return null;
  const profile: CreatorProfile = {
    name, headline: text(source.headline), bio: text(source.bio), location: text(source.location), niches: text(source.niches), availability: text(source.availability),
    instagram: link(source.instagram), tiktok: link(source.tiktok), youtube: link(source.youtube), portfolio: link(source.portfolio),
  };
  if (source.rates && typeof source.rates === "object") {
    const saved = source.rates as Record<string, unknown>, rates: Rates = {};
    for (const { key } of RATE_FIELDS) { const value = saved[key]; if (value === null || (typeof value === "number" && Number.isInteger(value) && value > 0)) rates[key] = value; }
    profile.rates = rates;
  }
  if ((RATE_VISIBILITY as readonly unknown[]).includes(source.ratesVisibility)) profile.ratesVisibility = source.ratesVisibility as RateVisibility;
  return profile;
}

const text = (value: unknown) => typeof value === "string" ? value.trim() : "";
const link = (value: unknown) => safeLink(text(value)) ? text(value) : "";
