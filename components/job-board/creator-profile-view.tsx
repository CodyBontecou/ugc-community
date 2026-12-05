import { ArrowUpRight } from "lucide-react";
import type { CreatorProfile } from "@/lib/job-board/profiles";
import type { PublicSocialStats } from "@/lib/job-board/social-stats/refresh";
import { SocialStatsView } from "./social-stats-view";

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map(part => part.charAt(0).toUpperCase()).join("") || "·";
}

export function CreatorProfileView({ profile, socialStats = [] }: { profile: CreatorProfile; socialStats?: PublicSocialStats[] }) {
  const links = [["Instagram", profile.instagram], ["TikTok", profile.tiktok], ["YouTube", profile.youtube], ["Portfolio", profile.portfolio]].filter(([, url]) => url);
  const tags = [profile.location, ...profile.niches.split(",")].map(value => value?.trim()).filter(Boolean);
  return <article className="min-w-0 overflow-hidden rounded-[28px] border border-peach-200 bg-white [overflow-wrap:anywhere]">
    <div aria-hidden="true" className="h-24 bg-gradient-to-r from-butter via-apricot to-[#FF8FAE] sm:h-28" />
    <div className="space-y-5 px-5 pb-6 sm:px-8 sm:pb-8">
      <div className="-mt-11 flex size-[88px] items-center justify-center rounded-full border-[5px] border-white bg-gradient-to-br from-sun via-coral-dark to-rose text-[28px] font-bold text-white" aria-hidden="true">{initials(profile.name)}</div>
      <div>
        <p className="mb-1.5 text-xs font-semibold uppercase tracking-[0.12em] text-clay">Creator profile</p>
        <h2 className="mb-2 text-[clamp(2rem,4vw,2.6rem)] leading-[1.05]">{profile.name}</h2>
        <p className="text-lg leading-snug text-warm-gray-700">{profile.headline}</p>
      </div>
      {tags.length > 0 && <ul aria-label="Location and niches" className="flex flex-wrap gap-2">{tags.map((tag, index) => <li key={`${tag}-${index}`} className={`rounded-full px-3 py-1.5 text-[13px] font-medium ${index === 0 && profile.location ? "bg-butter-soft text-amber-deep" : "bg-peach-100 text-clay"}`}>{tag}</li>)}</ul>}
      {profile.availability && <p className="flex items-center gap-2.5 rounded-2xl bg-[#EFFAF4] px-4 py-3 text-sm font-medium text-[#1F5A3D]"><span aria-hidden="true" className="size-2.5 shrink-0 rounded-full bg-[#2F9E68]" />{profile.availability}</p>}
      {profile.bio && <div><h3 className="mb-1.5 font-[family-name:var(--font-body)] text-xs font-semibold uppercase tracking-[0.12em] text-warm-gray-600">About</h3><p className="whitespace-pre-line leading-relaxed text-warm-gray-700">{profile.bio}</p></div>}
      <SocialStatsView stats={socialStats} />
      {links.length > 0 && <div className="flex flex-wrap gap-2">{links.map(([label, url]) => <a key={label} href={url} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex min-h-11 items-center gap-1.5 rounded-full border-[1.5px] border-[#EFE2DB] bg-white px-4 text-sm font-semibold text-warm-gray-800 hover:bg-peach-100">{label}<ArrowUpRight size={14} aria-hidden="true" /></a>)}</div>}
    </div>
  </article>;
}
