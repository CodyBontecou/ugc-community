import type { ReactNode } from "react";
import { ArrowUpRight } from "lucide-react";
import type { CreatorProfile } from "@/lib/job-board/profiles";
import type { PublicSpace } from "@/lib/job-board/spaces";
import type { ReportTarget } from "@/lib/job-board/space-report-reasons";
import { CustomSpaceFrame } from "./custom-space-frame";
import { ReportSpace } from "./report-space";
import { creatorLinks, firstName, nicheList } from "./creator-display";
import { CommunityBadges, CommunityMain, RatesCard, VerifiedBrands, type ProfileCommunity } from "@/components/community/profile-sections";
import { accentVars, type PublicBrand } from "@/lib/job-board/profile-brand-shared";
import { CreatorAvatar, CreatorCover } from "./creator-identity";
import { ReportProfileImages } from "@/components/community/report-profile-images";

const label = "mb-2.5 text-sm font-medium text-warm-gray-600";

/**
 * A creator's profile as a full page (the "Creator profile" view of the redesign canvas): cover, large
 * avatar and name, platform links, about and their own space on the left; availability, a way to work
 * with them and the niches they fit on the right. `contact` fills the "Work with" card, since what a
 * reader can do next depends on how they got here. Smaller places (editor preview, application form,
 * admin) keep the compact CreatorProfileView card.
 */
export function CreatorProfilePage({ profile, space, reportTarget, contact, eyebrowText = "UGC creator", calendar, community, lead, brand }: {
  profile: CreatorProfile;
  space?: PublicSpace | null;
  reportTarget?: ReportTarget;
  contact: ReactNode;
  eyebrowText?: string;
  /** Their shared calendar: the next-opening chip and where it lives. */
  calendar?: { chip: string | null; href: string } | null;
  /** Portfolio, verified work and rates; each part shows only when it has something. */
  community?: ProfileCommunity;
  /** Shown above About (the applicant page puts the creator's message here). */
  lead?: ReactNode;
  /** Their photo, header and accent (lib/job-board/profile-brand.ts publicBrand). */
  brand?: PublicBrand | null;
}) {
  const first = firstName(profile.name);
  const links = creatorLinks(profile);
  const niches = nicheList(profile.niches);
  const reportFile = (brand?.photo ?? brand?.header)?.split("/").pop();
  return <div style={accentVars(brand?.accent ?? null)}>
    <CreatorCover brand={brand} seed={profile.name} className="h-28 rounded-[12px] sm:h-40 lg:h-52" />
    <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-12">
      <div className="min-w-0 [overflow-wrap:anywhere] sm:pl-6">
        <CreatorAvatar name={profile.name} brand={brand} seed={profile.name} className="relative -mt-11 size-[88px] border-[5px] border-warm-white text-[28px] sm:-mt-14 sm:size-28 sm:text-4xl" />
        <p className={`mb-1.5 mt-4 text-sm ${brand?.accent ? "font-medium text-[var(--accent)] dark:text-[var(--accent-dark)]" : "text-warm-gray-600"}`}>{eyebrowText}</p>
        <h1 className="mb-2 text-[clamp(2.25rem,5vw,3rem)] leading-[1.05] tracking-[-0.045em]">{profile.name}</h1>
        <p className="mb-5 max-w-[620px] text-lg leading-snug text-warm-gray-700">{profile.headline}</p>
        {community && <CommunityBadges community={community} />}
        {community && <VerifiedBrands community={community} />}
        {(links.length > 0 || profile.location) && <ul aria-label="Links and location" className="mb-10 flex flex-wrap gap-2">
          {links.map(link => <li key={link.label}><a href={link.url} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex h-9 items-center gap-1.5 rounded-[8px] border border-field-line bg-surface px-3 text-sm font-medium text-warm-gray-900 hover:bg-peach-100">{link.label}<ArrowUpRight size={14} aria-hidden="true" className="text-warm-gray-500" /></a></li>)}
          {profile.location && <li className="inline-flex h-9 items-center rounded-[8px] bg-peach-100 px-3 text-sm text-warm-gray-700">{profile.location}</li>}
        </ul>}
        {lead}
        {community && <CommunityMain community={community} name={profile.name} first={first} />}
        {profile.bio && <section className="mb-10"><h2 className={label}>About</h2><p className="max-w-[680px] whitespace-pre-line text-[17px] leading-relaxed text-warm-gray-800">{profile.bio}</p></section>}
        {space && <section className="min-w-0"><h2 className={label}>{first}’s space</h2><CustomSpaceFrame title={`${profile.name}’s space`} html={space.html} css={space.css} videos={space.videos} />{reportTarget && <div className="mt-2"><ReportSpace target={reportTarget} name={first} /></div>}</section>}
      </div>
      <aside className="flex min-w-0 flex-col gap-4 lg:pt-6">
        <div className={`flex flex-col gap-3.5 rounded-[12px] border border-field-line bg-surface p-6 ${brand?.accent ? "border-t-4 border-t-[var(--accent)] dark:border-t-[var(--accent-dark)]" : ""}`}>
          {profile.availability && <p className="flex items-center gap-2 rounded-[8px] bg-[#E9F8EE] px-3 py-2.5 text-sm text-[#0F5C2E] dark:bg-[#12291D] dark:text-[#8FE0B5]"><span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-[#2F9E68]" /><span><span className="sr-only">Availability: </span>{profile.availability}</span></p>}
          {calendar && <a href={calendar.href} className="flex items-center justify-between gap-3 rounded-[8px] border border-field-line bg-warm-white px-3 py-2.5 text-sm hover:border-field-line-strong">
            <span className="flex items-center gap-2"><span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-ink" />{calendar.chip || "Fully booked for now"}</span>
            <span className="font-medium underline underline-offset-4">See calendar</span>
          </a>}
          <h2 className="text-[22px] tracking-[-0.02em]">Work with {first}</h2>
          {contact}
        </div>
        {community && <RatesCard community={community} />}
        {niches.length > 0 && <div className="rounded-[12px] border border-field-line bg-warm-white p-5">
          <h2 className={label}>Good fit for</h2>
          <ul className="flex flex-wrap gap-1.5">{niches.map((niche, index) => <li key={`${niche}-${index}`} className="rounded-full bg-peach-100 px-2.5 py-1 text-[13px] capitalize text-warm-gray-800">{niche}</li>)}</ul>
        </div>}
        <p className="px-1 text-xs text-warm-gray-600">Profile written by the creator. ugc.community doesn’t verify follower counts{community?.collabs.length ? "; only jobs marked verified were confirmed by the brand." : " or past work."}</p>
        {reportFile && <div className="px-1"><ReportProfileImages file={reportFile} name={profile.name} /></div>}
      </aside>
    </div>
  </div>;
}
