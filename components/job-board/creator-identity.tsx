import type { CSSProperties } from "react";
import type { PublicBrand } from "@/lib/job-board/profile-brand-shared";
import { brandSwatch } from "@/lib/job-board/showcase-display";
import { creatorInitials } from "./creator-display";

/**
 * A creator's brand kit on the page: the cover (their header image, else a flat tint of their accent, else the flat
 * swatch tint every creator gets in the TrustMRR redesign) and the avatar (their photo, else initials on their accent
 * or swatch). The accent comes from --accent / --accent-dark, which the profile wrapper sets with accentVars().
 * The swatch is picked from the creator's name, so a card and the profile it opens use the same color.
 */

const SWATCH_COVER = "bg-[var(--tint)] dark:bg-[var(--tint-dark)]";
const swatchVars = (seed: string) => { const swatch = brandSwatch(seed); return { "--tint": swatch.tint, "--tint-dark": swatch.tintDark } as CSSProperties; };
const TINT_COVER = "bg-[color-mix(in_srgb,var(--accent)_14%,#FFFFFF)] dark:bg-[color-mix(in_srgb,var(--accent-dark)_14%,#0A0A0A)]";

export function CreatorCover({ brand, seed, className }: { brand?: PublicBrand | null; seed: string; className: string }) {
  const band = brand?.accent ? "border-b-4 border-b-[var(--accent)] dark:border-b-[var(--accent-dark)]" : "";
  if (brand?.header) {
    // The box sets the size: globals.css gives every img `height: auto`, which beats height utilities.
    return <div className={`${className} ${band} relative overflow-hidden bg-warm-gray-100`}>
      {/* eslint-disable-next-line @next/next/no-img-element -- From R2; the Worker has no image optimizer. */}
      <img src={brand.header} alt="" className="absolute inset-0 size-full !h-full object-cover" />
    </div>;
  }
  return <div aria-hidden="true" style={brand?.accent ? undefined : swatchVars(seed)} className={`${className} ${band} ${brand?.accent ? TINT_COVER : SWATCH_COVER}`} />;
}

/** `className` sets size, text size and border. Decorative (alt=""): the name is always next to it. */
export function CreatorAvatar({ name, brand, className }: { name: string; brand?: PublicBrand | null; className: string }) {
  if (brand?.photo) {
    // eslint-disable-next-line @next/next/no-img-element -- From R2; the Worker has no image optimizer.
    return <img src={brand.photo} alt="" className={`${className} aspect-square shrink-0 rounded-full bg-warm-gray-100 object-cover`} />;
  }
  if (brand?.accent) return <div aria-hidden="true" className={`${className} flex shrink-0 items-center justify-center rounded-full font-bold bg-[color-mix(in_srgb,var(--accent)_16%,#FFFFFF)] text-[var(--accent)] dark:bg-[color-mix(in_srgb,var(--accent-dark)_18%,#0A0A0A)] dark:text-[var(--accent-dark)]`}>{creatorInitials(name)}</div>;
  // No kit yet: white initials on the creator's swatch, like the rest of the redesign's brand tiles.
  return <div aria-hidden="true" style={{ background: brandSwatch(name).solid }} className={`${className} flex shrink-0 items-center justify-center rounded-full font-bold text-white`}>{creatorInitials(name)}</div>;
}
