/**
 * A creator's brand kit (branding options canvas, option C): profile photo, header image and accent color.
 * Client-safe: limits, presets and types only.
 *
 * Accents are presets, never free colors: each pair passes 4.5:1 as text on the light page (#FFFFFF, #FDF9F7) and on
 * the dark one (#0A0A0A, #1A1A1A), so whatever a creator picks stays readable.
 */

export const ACCENTS = {
  rose: { label: "Rose", light: "#B42A57", dark: "#FF8FB0" },
  clay: { label: "Clay", light: "#A83B2D", dark: "#FF9A8B" },
  amber: { label: "Amber", light: "#7A4B0A", dark: "#FFC65C" },
  green: { label: "Green", light: "#1F6B4F", dark: "#6EE7B7" },
  teal: { label: "Teal", light: "#0E6371", dark: "#67D4E4" },
  blue: { label: "Blue", light: "#2F4FC4", dark: "#9DB2FF" },
  violet: { label: "Violet", light: "#6B3FB8", dark: "#C4A8FF" },
  ink: { label: "Ink", light: "#1A1614", dark: "#EDEDED" },
} as const;
export type AccentId = keyof typeof ACCENTS;
export const ACCENT_IDS = Object.keys(ACCENTS) as [AccentId, ...AccentId[]];
export const isAccent = (value: unknown): value is AccentId => typeof value === "string" && value in ACCENTS;

export type ProfileImageKind = "photo" | "header";
/** The editor crops and scales before uploading; the server only enforces bytes. */
export const PROFILE_IMAGE = {
  photo: { width: 512, height: 512, maxBytes: 2 * 1024 * 1024, label: "Profile photo" },
  header: { width: 1500, height: 500, maxBytes: 3 * 1024 * 1024, label: "Header image" },
} as const satisfies Record<ProfileImageKind, { width: number; height: number; maxBytes: number; label: string }>;

/** What a public page shows: image URLs (null when unset or hidden by moderation) and the accent. */
export interface PublicBrand { photo: string | null; header: string | null; accent: AccentId | null }
/** What the owner sees in the editor: also whether an image was hidden after a report. */
export interface OwnBrand extends PublicBrand { photoHidden: boolean; headerHidden: boolean }

/** What the profile shows of the creator's own kit: hidden images fall back to the defaults. */
export const shownBrand = (brand: OwnBrand): PublicBrand => ({ photo: brand.photoHidden ? null : brand.photo, header: brand.headerHidden ? null : brand.header, accent: brand.accent });

/** Window event the kit editor sends on each change, so the profile form's live preview on the same page follows it. */
export const BRAND_KIT_EVENT = "ugc:brand-kit";

export const NO_BRAND: PublicBrand = { photo: null, header: null, accent: null };

/** A brand kit as stored on board_creator_profiles (migration 0029). */
export interface BrandRow { photo_file: string | null; header_file: string | null; accent: string | null; photo_hidden_at: number | null; header_hidden_at: number | null }
const MEDIA_FILE = /^[a-f0-9]{32}\.(png|jpg|webp)$/;
/** The public URL of a stored profile image, or null for an empty or malformed name. */
export const profileMediaUrl = (file: string | null) => file && MEDIA_FILE.test(file) ? `/profile-media/${file}` : null;
/** What public pages show of a stored kit: images an admin hid are left out. */
export const brandFromRow = (row: BrandRow | null): PublicBrand => ({
  photo: row && row.photo_hidden_at === null ? profileMediaUrl(row.photo_file) : null,
  header: row && row.header_hidden_at === null ? profileMediaUrl(row.header_file) : null,
  accent: row && isAccent(row.accent) ? row.accent : null,
});

/** CSS custom properties a profile wrapper sets so children can use the accent (see accentVars users). */
export function accentVars(accent: AccentId | null): Record<string, string> | undefined {
  if (!accent) return undefined;
  return { "--accent": ACCENTS[accent].light, "--accent-dark": ACCENTS[accent].dark };
}
