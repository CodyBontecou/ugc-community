import type { CreatorProfile } from "@/lib/job-board/profiles";
import { creatorPlatforms, platformLogo } from "./creator-display";

/**
 * The creator's TikTok, Instagram and YouTube as small logo links (logo.dev). They sit above a row's stretched link
 * (relative z-10), so a click on a logo opens the profile on that platform and a click anywhere else opens the creator.
 */
export function CreatorSocials({ profile, className = "" }: { profile: Pick<CreatorProfile, "name" | "tiktok" | "instagram" | "youtube">; className?: string }) {
  const platforms = creatorPlatforms(profile);
  if (!platforms.length) return <span className={`text-[12px] text-warm-gray-500 ${className}`}>—</span>;
  return <span className={`relative z-10 flex items-center gap-1.5 ${className}`}>
    {platforms.map(platform => <a key={platform.id} href={profile[platform.id]} target="_blank" rel="noopener noreferrer nofollow ugc" aria-label={`${profile.name} on ${platform.label}`} title={platform.label}
      className="grid size-7 place-items-center rounded-[7px] border border-field-line bg-white transition-colors hover:border-warm-gray-400">
      {/* eslint-disable-next-line @next/next/no-img-element -- Third-party logo CDN; the Worker has no image optimizer. */}
      <img src={platformLogo(platform.domain)} alt="" width={18} height={18} loading="lazy" decoding="async" referrerPolicy="origin" className="size-[18px] rounded-[4px] object-contain" />
    </a>)}
  </span>;
}
