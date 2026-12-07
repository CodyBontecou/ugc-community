import type { PublicBrand } from "@/lib/job-board/profile-brand-shared";
import { creatorInitials } from "./creator-display";

/**
 * A creator's brand kit on the page: the cover (their header image, else a flat tint of their accent, else the
 * default sunset strip) and the avatar (their photo, else initials). The accent comes from --accent / --accent-dark,
 * which the profile wrapper sets with accentVars().
 */

const DEFAULT_COVER = "bg-[linear-gradient(120deg,#FFE7A3_0%,#FFB48A_45%,#FF8FAE_100%)] dark:bg-none dark:bg-warm-gray-100";
const TINT_COVER = "bg-[color-mix(in_srgb,var(--accent)_14%,#FFFFFF)] dark:bg-[color-mix(in_srgb,var(--accent-dark)_14%,#0A0A0A)]";

export function CreatorCover({ brand, className }: { brand?: PublicBrand | null; className: string }) {
  const band = brand?.accent ? "border-b-4 border-b-[var(--accent)] dark:border-b-[var(--accent-dark)]" : "";
  if (brand?.header) {
    // The box sets the size: globals.css gives every img `height: auto`, which beats height utilities.
    return <div className={`${className} ${band} relative overflow-hidden bg-warm-gray-100`}>
      {/* eslint-disable-next-line @next/next/no-img-element -- From R2; the Worker has no image optimizer. */}
      <img src={brand.header} alt="" className="absolute inset-0 size-full !h-full object-cover" />
    </div>;
  }
  return <div aria-hidden="true" className={`${className} ${band} ${brand?.accent ? TINT_COVER : DEFAULT_COVER}`} />;
}

/** `className` sets size, text size and border. Decorative (alt=""): the name is always next to it. */
export function CreatorAvatar({ name, brand, className }: { name: string; brand?: PublicBrand | null; className: string }) {
  if (brand?.photo) {
    // eslint-disable-next-line @next/next/no-img-element -- From R2; the Worker has no image optimizer.
    return <img src={brand.photo} alt="" className={`${className} aspect-square shrink-0 rounded-full bg-warm-gray-100 object-cover`} />;
  }
  const tone = brand?.accent
    ? "bg-[color-mix(in_srgb,var(--accent)_16%,#FFFFFF)] text-[var(--accent)] dark:bg-[color-mix(in_srgb,var(--accent-dark)_18%,#0A0A0A)] dark:text-[var(--accent-dark)]"
    : "bg-[#FFE7A3] text-[#7A3412]";
  return <div aria-hidden="true" className={`${className} flex shrink-0 items-center justify-center rounded-full font-semibold ${tone}`}>{creatorInitials(name)}</div>;
}
