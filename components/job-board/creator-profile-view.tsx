import { ArrowUpRight } from "lucide-react";
import type { CreatorProfile } from "@/lib/job-board/profiles";
import { CustomSpaceFrame } from "./custom-space-frame";
import type { PublicSpace } from "@/lib/job-board/spaces";
import type { ReportTarget } from "@/lib/job-board/space-report-reasons";
import { ReportSpace } from "./report-space";

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map(part => part.charAt(0).toUpperCase()).join("") || "·";
}

/** The profile card, and under it the creator's own HTML/CSS space when they have one switched on. */
export function CreatorProfileView({ profile, headingLevel = 2, space, reportTarget }: { profile: CreatorProfile; headingLevel?: 1 | 2; space?: PublicSpace | null; reportTarget?: ReportTarget }) {
  const Name = headingLevel === 1 ? "h1" : "h2";
  const links = [["Instagram", profile.instagram], ["TikTok", profile.tiktok], ["YouTube", profile.youtube], ["Portfolio", profile.portfolio]].filter(([, url]) => url);
  const tags = [profile.location, ...profile.niches.split(",")].map(value => value?.trim()).filter(Boolean);
  return <><article className="min-w-0 overflow-hidden rounded-[28px] border border-peach-200 bg-surface [overflow-wrap:anywhere]">
    <div aria-hidden="true" className="h-24 bg-gradient-to-r from-butter via-apricot to-[#FF8FAE] dark:from-[#6B4614] dark:via-[#7A3420] dark:to-[#7A1F45] sm:h-28" />
    <div className="space-y-5 px-5 pb-6 sm:px-8 sm:pb-8">
      <div className="-mt-11 flex size-[88px] items-center justify-center rounded-full border-[5px] border-surface bg-gradient-to-br from-sun via-coral-dark to-rose text-[28px] font-bold text-white" aria-hidden="true">{initials(profile.name)}</div>
      <div>
        <p className="mb-1.5 text-xs font-semibold uppercase tracking-[0.12em] text-clay">Creator profile</p>
        <Name className="mb-2 text-[clamp(2rem,4vw,2.6rem)] leading-[1.05]">{profile.name}</Name>
        <p className="text-lg leading-snug text-warm-gray-700">{profile.headline}</p>
      </div>
      {tags.length > 0 && <ul aria-label="Location and niches" className="flex flex-wrap gap-2">{tags.map((tag, index) => <li key={`${tag}-${index}`} className={`rounded-full px-3 py-1.5 text-[13px] font-medium ${index === 0 && profile.location ? "bg-butter-soft text-amber-deep" : "bg-peach-100 text-clay"}`}>{tag}</li>)}</ul>}
      {profile.availability && <p className="flex items-center gap-2.5 rounded-2xl bg-success-soft px-4 py-3 text-sm font-medium text-success"><span aria-hidden="true" className="size-2.5 shrink-0 rounded-full bg-[#2F9E68]" />{profile.availability}</p>}
      {profile.bio && <div><h3 className="mb-1.5 font-[family-name:var(--font-body)] text-xs font-semibold uppercase tracking-[0.12em] text-warm-gray-600">About</h3><p className="whitespace-pre-line leading-relaxed text-warm-gray-700">{profile.bio}</p></div>}
      {links.length > 0 && <div className="flex flex-wrap gap-2">{links.map(([label, url]) => <a key={label} href={url} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex min-h-11 items-center gap-1.5 rounded-full border-[1.5px] border-field-line bg-surface px-4 text-sm font-semibold text-warm-gray-800 hover:bg-peach-100">{label}<ArrowUpRight size={14} aria-hidden="true" /></a>)}</div>}
    </div>
  </article>
  {space && <section aria-label={`${profile.name}’s space`} className="min-w-0"><CustomSpaceFrame title={`${profile.name}’s space`} html={space.html} css={space.css} videos={space.videos} />{reportTarget && <div className="mt-2"><ReportSpace target={reportTarget} name={profile.name.split(/\s+/)[0] || profile.name} /></div>}</section>}
  </>;
}
