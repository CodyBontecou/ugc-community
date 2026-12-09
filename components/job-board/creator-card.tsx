import { BadgeCheck } from "lucide-react";
import { creatorPlatforms, nicheList } from "@/components/job-board/creator-display";
import { CreatorAvatar, CreatorCover } from "@/components/job-board/creator-identity";
import type { ListedCreator } from "@/lib/job-board/creator-listing";
import { accentVars } from "@/lib/job-board/profile-brand-shared";
import { formatRate } from "@/lib/job-board/rates";

/**
 * One creator in a card grid: the directory (/ugc-creators) and the homepage's Creators view. Plain markup for the Worker.
 * `level` is the name's heading level: 2 in the directory, 3 under a section heading on the homepage.
 */
export function CreatorCard({ creator: { profile, slug, extras, brand }, chip, level = 2 }: { creator: ListedCreator; chip?: string | null; level?: 2 | 3 }) {
  const Name = level === 3 ? "h3" : "h2";
  const platform = creatorPlatforms(profile)[0];
  const niche = nicheList(profile.niches)[0];
  return <li><a href={`/ugc-creators/${slug}`} style={accentVars(brand?.accent ?? null)} className="group flex h-full flex-col overflow-hidden rounded-[12px] border border-field-line bg-surface [overflow-wrap:anywhere] hover:border-field-line-strong">
    <div className="relative">
      <CreatorCover brand={brand} seed={profile.name} className="h-20" />
      <CreatorAvatar name={profile.name} brand={brand} seed={profile.name} className="absolute -bottom-6 left-[18px] size-[52px] border-[3px] border-surface text-[15px]" />
    </div>
    <div className="flex flex-1 flex-col gap-2 px-[18px] pt-8 pb-[18px]">
      <Name className="text-[15px] font-bold leading-snug group-hover:underline">{profile.name}</Name>
      <p className="text-sm leading-[1.45] text-warm-gray-600">{profile.headline}</p>
      {extras.verified > 0 && <span className="inline-flex w-fit items-center gap-1 text-xs font-medium text-[#0F5C2E] dark:text-[#8FE0B5]"><BadgeCheck size={14} aria-hidden="true" />{extras.verified} verified {extras.verified === 1 ? "job" : "jobs"}</span>}
      {/* eslint-disable-next-line @next/next/no-img-element -- Thumbnails from R2; the Worker has no image optimizer. */}
      {extras.videos >= 3 && extras.thumbnails.length > 0 && <span aria-hidden="true" className="grid grid-cols-3 gap-1.5">{extras.thumbnails.map(src => <img key={src} src={src} alt="" loading="lazy" className="aspect-[9/13] w-full rounded-[6px] bg-peach-100 object-cover" />)}</span>}
      {extras.formats.length > 0 && <span className="flex flex-wrap gap-1">{extras.formats.slice(0, 3).map(format => <span key={format} className="rounded-full bg-peach-100 px-2 py-0.5 text-[11px] text-warm-gray-700">{format}</span>)}</span>}
      {(extras.videos > 0 || extras.publicRate) && <span className="flex items-center justify-between gap-2 text-[13px] text-warm-gray-600">{extras.videos > 0 ? <span>{extras.videos} {extras.videos === 1 ? "video" : "videos"}</span> : <span />}{extras.publicRate && <span>From <span className="font-mono font-medium text-warm-gray-900">{formatRate(extras.publicRate)}</span></span>}</span>}
      {chip && <span className="inline-flex h-[26px] w-fit items-center gap-1.5 rounded-full bg-warm-gray-100 px-2.5 text-xs font-medium"><span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-ink" />{chip}</span>}
      {profile.availability && <p className="flex items-center gap-2 text-[13px] text-[#0F6B33] dark:text-[#8FE0B5]"><span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-[#2F9E68]" />{profile.availability}</p>}
      {(platform || niche || profile.location) && <p className="mt-auto flex flex-wrap gap-1.5 pt-1 text-xs font-medium">
        {platform && <span className="rounded-full border border-field-line px-2.5 py-1 text-warm-gray-800">{platform.label}</span>}
        {niche && <span className="rounded-full bg-peach-100 px-2.5 py-1 capitalize text-warm-gray-800">{niche}</span>}
        {profile.location && <span className="rounded-full px-1 py-1 font-normal text-warm-gray-600">{profile.location}</span>}
      </p>}
    </div>
  </a></li>;
}

/** The card grid's columns, shared so the homepage and directory line up. */
export const CREATOR_GRID = "grid grid-cols-[repeat(auto-fill,minmax(min(100%,240px),1fr))] gap-4";
