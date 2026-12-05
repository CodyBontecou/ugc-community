import type { ReactNode } from "react";
import { ArrowUpRight } from "lucide-react";
import type { CreatorProfile } from "@/lib/job-board/profiles";
import type { PublicSpace } from "@/lib/job-board/spaces";
import type { ReportTarget } from "@/lib/job-board/space-report-reasons";
import { CustomSpaceFrame } from "./custom-space-frame";
import { ReportSpace } from "./report-space";
import { creatorInitials, creatorLinks, firstName, nicheList } from "./creator-display";

const eyebrow = "mb-3.5 font-[family-name:var(--font-body)] text-[13px] font-semibold uppercase tracking-[0.12em] text-warm-gray-600";

/**
 * A creator's profile as a full page (the "Creator profile" view of the redesign canvas): cover, large
 * avatar and name, platform links, about and their own space on the left; availability, a way to work
 * with them and the niches they fit on the right. `contact` fills the "Work with" card, since what a
 * reader can do next depends on how they got here. Smaller places (editor preview, application form,
 * admin) keep the compact CreatorProfileView card.
 */
export function CreatorProfilePage({ profile, space, reportTarget, contact, eyebrowText = "UGC creator" }: {
  profile: CreatorProfile;
  space?: PublicSpace | null;
  reportTarget?: ReportTarget;
  contact: ReactNode;
  eyebrowText?: string;
}) {
  const first = firstName(profile.name);
  const links = creatorLinks(profile);
  const niches = nicheList(profile.niches);
  return <>
    <div aria-hidden="true" className="h-36 rounded-[28px] bg-gradient-to-r from-butter via-apricot to-[#FF8FAE] dark:from-[#6B4614] dark:via-[#7A3420] dark:to-[#7A1F45] sm:h-60 sm:rounded-[32px]" />
    <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-12">
      <div className="min-w-0 [overflow-wrap:anywhere] sm:pl-8">
        <div aria-hidden="true" className="-mt-12 flex size-24 items-center justify-center rounded-full border-[5px] border-cream bg-gradient-to-br from-sun via-coral-dark to-rose text-3xl font-bold text-white sm:-mt-16 sm:size-32 sm:border-[6px] sm:text-[40px]">{creatorInitials(profile.name)}</div>
        <p className="mt-5 mb-2 text-xs font-semibold uppercase tracking-[0.14em] text-clay">{eyebrowText}</p>
        <h1 className="mb-2 text-[clamp(2.5rem,6vw,3.75rem)] leading-none">{profile.name}</h1>
        <p className="mb-5 max-w-[620px] text-lg leading-snug text-warm-gray-700 sm:text-[19px]">{profile.headline}</p>
        {(links.length > 0 || profile.location) && <ul aria-label="Links and location" className="mb-10 flex flex-wrap gap-2">
          {links.map(link => <li key={link.label}><a href={link.url} target="_blank" rel="noopener noreferrer nofollow" className={`inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 text-sm font-medium hover:opacity-80 ${link.tone}`}>{link.label}<ArrowUpRight size={14} aria-hidden="true" /></a></li>)}
          {profile.location && <li className="inline-flex min-h-11 items-center rounded-full bg-butter-soft px-4 text-sm font-medium text-amber-deep">{profile.location}</li>}
        </ul>}
        {profile.bio && <section className="mb-10"><h2 className={eyebrow}>About</h2><p className="max-w-[680px] whitespace-pre-line text-[17px] leading-relaxed text-warm-gray-700">{profile.bio}</p></section>}
        {space && <section className="min-w-0"><h2 className={eyebrow}>{first}’s space</h2><CustomSpaceFrame title={`${profile.name}’s space`} html={space.html} css={space.css} videos={space.videos} />{reportTarget && <div className="mt-2"><ReportSpace target={reportTarget} name={first} /></div>}</section>}
      </div>
      <aside className="flex min-w-0 flex-col gap-4 lg:pt-8">
        <div className="flex flex-col gap-4 rounded-[28px] border border-peach-200 bg-surface p-6 shadow-[0_24px_60px_rgba(184,67,46,0.10)] dark:shadow-none sm:p-7">
          {profile.availability && <p className="flex items-center gap-2.5 rounded-2xl bg-success-soft px-4 py-3 text-sm font-medium text-success"><span aria-hidden="true" className="size-2.5 shrink-0 rounded-full bg-[#2F9E68]" /><span><span className="sr-only">Availability: </span>{profile.availability}</span></p>}
          <h2 className="text-3xl">Work with {first}</h2>
          {contact}
        </div>
        {niches.length > 0 && <div className="flex flex-col gap-2.5 rounded-[22px] bg-tint p-5 sm:p-6">
          <h2 className={`${eyebrow} !mb-0`}>Good fit for</h2>
          <ul className="flex flex-wrap gap-1.5">{niches.map((niche, index) => <li key={`${niche}-${index}`} className="rounded-xl border border-peach-200 bg-surface px-3 py-1.5 text-sm text-warm-gray-800">{niche}</li>)}</ul>
        </div>}
        <p className="px-1 text-xs text-warm-gray-600">Profile written by the creator. ugc.community doesn’t verify follower counts or past work.</p>
      </aside>
    </div>
  </>;
}
