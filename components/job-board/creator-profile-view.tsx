import { ArrowUpRight } from "lucide-react";
import type { CreatorProfile } from "@/lib/job-board/profiles";
import { CustomSpaceFrame } from "./custom-space-frame";
import type { PublicSpace } from "@/lib/job-board/spaces";
import type { ReportTarget } from "@/lib/job-board/space-report-reasons";
import { ReportSpace } from "./report-space";
import { accentVars, type PublicBrand } from "@/lib/job-board/profile-brand-shared";
import { CreatorAvatar, CreatorCover } from "./creator-identity";

/** The profile card, and under it the creator's own HTML/CSS space when they have one switched on. */
export function CreatorProfileView({ profile, headingLevel = 2, space, reportTarget, brand }: { profile: CreatorProfile; headingLevel?: 1 | 2; space?: PublicSpace | null; reportTarget?: ReportTarget; brand?: PublicBrand | null }) {
  const Name = headingLevel === 1 ? "h1" : "h2";
  const links = [["Instagram", profile.instagram], ["TikTok", profile.tiktok], ["YouTube", profile.youtube], ["Portfolio", profile.portfolio]].filter(([, url]) => url);
  const tags = [profile.location, ...profile.niches.split(",")].map(value => value?.trim()).filter(Boolean);
  return <><article style={accentVars(brand?.accent ?? null)} className="min-w-0 overflow-hidden rounded-[12px] border border-field-line bg-surface [overflow-wrap:anywhere]">
    <CreatorCover brand={brand} seed={profile.name} className="h-20 sm:h-28" />
    <div className="space-y-5 px-5 pb-6 sm:px-8 sm:pb-8">
      <CreatorAvatar name={profile.name} brand={brand} seed={profile.name} className="relative -mt-9 size-[72px] border-4 border-surface text-2xl" />
      <div>
        <p className="mb-1 text-sm text-warm-gray-600">Creator profile</p>
        <Name className="mb-1.5 text-[clamp(1.75rem,4vw,2.25rem)] font-bold leading-[1.08] tracking-[-0.03em]">{profile.name}</Name>
        <p className="text-lg leading-snug text-warm-gray-700">{profile.headline}</p>
      </div>
      {tags.length > 0 && <ul aria-label="Location and niches" className="flex flex-wrap gap-2">{tags.map((tag, index) => <li key={`${tag}-${index}`} className={`rounded-full px-2.5 py-1 text-[13px] ${index === 0 && profile.location ? "border border-field-line text-warm-gray-700" : "bg-peach-100 capitalize text-warm-gray-800"}`}>{tag}</li>)}</ul>}
      {profile.availability && <p className="flex items-center gap-2.5 rounded-[8px] bg-[#E9F8EE] px-3 py-2.5 text-sm text-[#0F5C2E] dark:bg-[#12291D] dark:text-[#8FE0B5]"><span aria-hidden="true" className="size-2.5 shrink-0 rounded-full bg-[#2F9E68]" />{profile.availability}</p>}
      {profile.bio && <div><h3 className="mb-1.5 text-sm font-medium text-warm-gray-600">About</h3><p className="whitespace-pre-line leading-relaxed text-warm-gray-700">{profile.bio}</p></div>}
      {links.length > 0 && <div className="flex flex-wrap gap-2">{links.map(([label, url]) => <a key={label} href={url} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex h-9 items-center gap-1.5 rounded-[8px] border border-field-line bg-surface px-3 text-sm font-medium text-warm-gray-900 hover:bg-peach-100">{label}<ArrowUpRight size={14} aria-hidden="true" /></a>)}</div>}
    </div>
  </article>
  {space && <section aria-label={`${profile.name}’s space`} className="min-w-0"><CustomSpaceFrame title={`${profile.name}’s space`} html={space.html} css={space.css} videos={space.videos} />{reportTarget && <div className="mt-2"><ReportSpace target={reportTarget} name={profile.name.split(/\s+/)[0] || profile.name} /></div>}</section>}
  </>;
}
