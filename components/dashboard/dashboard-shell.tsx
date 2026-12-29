import Link from "next/link";
import { ArrowRight, Check, Search } from "lucide-react";
import { RoleSwitch } from "@/components/dashboard/role-choice";
import { ApplicationHistory } from "@/components/job-board/application-history";
import type { ApplicationHistoryEntry } from "@/lib/job-board/application-history";
import type { CreatorProfile } from "@/lib/job-board/profiles";
import type { CreatorCollab } from "@/lib/job-board/collabs";
import { hasRates } from "@/lib/job-board/rates";
import { ProfileViewsCard } from "@/components/analytics/creator-report";
import type { CreatorAnalytics } from "@/lib/analytics/creator-report";
import { StandOut } from "@/components/community/stand-out";
import { accentVars, type PublicBrand } from "@/lib/job-board/profile-brand-shared";
import { CreatorAvatar, CreatorCover } from "@/components/job-board/creator-identity";

export type DashboardProfile = { profile: CreatorProfile; shareId: string; searchable: boolean; publicSlug: string | null };

export const dashCard = "rounded-[12px] border border-field-line bg-surface";
export const dashSecondary = "inline-flex h-10 items-center justify-center gap-2 rounded-[8px] border border-field-line bg-surface px-3.5 text-sm font-medium text-warm-gray-900 hover:bg-peach-100";
export const dashPrimary = "primary-action inline-flex h-11 items-center justify-center gap-2 rounded-[8px] px-[18px] text-[15px] font-semibold";

/** The creator side of /dashboard: quick-apply profile and application history. */
export function DashboardShell({ userName, profile, applications, community, brand = null, analytics = null }: {
  userName: string;
  /** undefined: couldn't load; null: none saved yet. */
  profile: DashboardProfile | null | undefined;
  applications: ApplicationHistoryEntry[] | null;
  /** Portfolio size and verified-work requests; undefined when they couldn't load. */
  community?: { videos: number; collabs: CreatorCollab[] };
  /** Their photo, header and accent, as their profile shows them. */
  brand?: PublicBrand | null;
  /** The last 30 days of profile views; null for hidden profiles, or when they couldn't load. */
  analytics?: CreatorAnalytics | null;
}) {
  const collabsByApplication = community ? Object.fromEntries(community.collabs.map(collab => [collab.applicationId, collab])) : undefined;
  const firstName = userName.trim().split(/\s+/)[0] || "there";
  const fresh = profile === null && applications !== null && applications.length === 0;
  return (
    <div className="min-w-0" data-testid="creator-dashboard">
      <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="mb-1.5 break-words text-[36px] leading-[1.05] tracking-[-0.035em]">Hey {firstName}</h1>
          <p className="text-[15px] text-warm-gray-600">{fresh ? "Three quick steps and you’re ready to apply." : "Find your next brief and keep your applications in one place."}</p>
        </div>
        {!fresh && <Link href="/jobs" className={dashPrimary}><Search size={16} aria-hidden="true" />Browse jobs</Link>}
      </div>

      {!fresh && profile && community && <StandOut searchable={profile.searchable} videos={community.videos} hasRates={hasRates(profile.profile.rates)}
        verified={community.collabs.filter(collab => collab.status === "confirmed").length} hasPhoto={Boolean(brand?.photo)} />}
      {!fresh && analytics && <ProfileViewsCard report={analytics} />}
      {fresh ? <GetReady /> : (
        <div className="flex flex-wrap items-start gap-6">
          <ProfileCard profile={profile} brand={brand} initial={firstName.charAt(0).toUpperCase()} />
          <div className="min-w-0 flex-[999_1_560px]"><ApplicationHistory applications={applications} collabs={collabsByApplication} /></div>
        </div>
      )}

      <p className="mt-8 text-center"><RoleSwitch current="creator" /></p>
    </div>
  );
}

function GetReady() {
  const steps: [string, string, string | null][] = [
    ["Create your account", "Done. You’re signed in.", null],
    ["Make your quick-apply profile", "Your name, a headline, a short bio and at least one work link. Brands see it with every application.", "/apply-profile"],
    ["Send your first application", "Find a brief that fits and apply by email in a couple of taps.", "/jobs"],
  ];
  return (
    <section aria-labelledby="get-ready" className={`${dashCard} p-6 sm:p-7`}>
      <h2 id="get-ready" className="mb-1 text-[22px] tracking-[-0.02em]">Get ready to apply</h2>
      <p className="mb-5 text-sm text-warm-gray-600"><span className="font-mono">1 of 3</span> done</p>
      <div aria-hidden="true" className="mb-6 h-1.5 rounded-full bg-peach-100"><div className="h-1.5 w-1/3 rounded-full sunset-fill" /></div>
      <ol className="flex flex-col gap-2.5">
        {steps.map(([title, body, href], index) => {
          const done = index === 0, next = index === 1;
          return <li key={title} className={`flex gap-3 rounded-[10px] border p-4 ${done ? "border-field-line bg-warm-white" : next ? "border-ink" : "border-field-line"}`}>
            <span aria-hidden="true" className={`flex size-6 shrink-0 items-center justify-center rounded-full font-mono text-xs ${done ? "bg-[#E9F8EE] text-[#0F6B33]" : next ? "sunset-badge" : "bg-peach-100 text-warm-gray-600"}`}>{done ? <Check size={13} strokeWidth={3} /> : index + 1}</span>
            <span className="flex min-w-0 flex-col gap-2.5">
              <span>
                <span className={`block text-[15px] font-semibold ${done ? "text-warm-gray-600 line-through" : "text-warm-gray-900"}`}>{title}<span className="sr-only">{done ? " (done)" : ""}</span></span>
                <span className="block text-sm text-warm-gray-600">{body}</span>
              </span>
              {next && href && <Link href={href} className={`${dashPrimary} self-start`}>Make your profile<ArrowRight size={16} aria-hidden="true" /></Link>}
              {!done && !next && href && <Link href={href} className={`${dashSecondary} self-start`}>Browse jobs</Link>}
            </span>
          </li>;
        })}
      </ol>
    </section>
  );
}

function ProfileCard({ profile, brand, initial }: { profile: DashboardProfile | null | undefined; brand: PublicBrand | null; initial: string }) {
  if (profile === undefined) return (
    <section role="alert" aria-labelledby="profile-heading" className={`${dashCard} w-full min-w-0 flex-[1_1_320px] p-[22px] md:max-w-[380px]`}>
      <h2 id="profile-heading" className="mb-1.5 text-[19px]">Your creator profile</h2>
      <p className="mb-4 text-sm text-warm-gray-600">Your profile status is temporarily unavailable. Open your profile to try again.</p>
      <Link href="/apply-profile" className={dashSecondary}>Open profile</Link>
    </section>
  );
  if (profile === null) return (
    <section aria-labelledby="profile-heading" className={`${dashCard} w-full min-w-0 flex-[1_1_320px] overflow-hidden md:max-w-[380px]`}>
      <div aria-hidden="true" className="h-[72px] bg-peach-100" />
      <div className="px-[22px] pb-[22px]">
        <span aria-hidden="true" className="-mt-7 mb-2.5 flex size-14 items-center justify-center rounded-full border-4 border-surface bg-warm-white text-lg font-semibold text-warm-gray-500">{initial}</span>
        <h2 id="profile-heading" className="mb-1 text-[19px]">Create your creator profile</h2>
        <p className="mb-4 text-sm text-warm-gray-600">Add your details and work links once, then reuse them for jobs that accept applications by email.</p>
        <Link href="/apply-profile" className={dashSecondary}>Set up profile<ArrowRight size={15} aria-hidden="true" /></Link>
      </div>
    </section>
  );
  const { profile: details } = profile;
  const links = [details.instagram, details.tiktok, details.youtube, details.portfolio].filter(Boolean).length;
  const niches = details.niches.split(",").map(niche => niche.trim()).filter(Boolean).slice(0, 3);
  return (
    <section aria-labelledby="profile-heading" style={accentVars(brand?.accent ?? null)} className={`${dashCard} w-full min-w-0 flex-[1_1_320px] overflow-hidden md:max-w-[380px]`}>
      <CreatorCover brand={brand} seed={details.name || initial} className="h-[72px]" />
      <div className="px-[22px] pb-[22px]">
        <CreatorAvatar name={details.name || initial} brand={brand} seed={details.name || initial} className="relative -mt-7 size-14 border-4 border-surface text-lg" />
        <h2 id="profile-heading" className="mb-0.5 mt-2.5 text-[19px]">Your profile is ready</h2>
        <p className="mb-3.5 text-sm text-warm-gray-600">{[...niches, `${links} work ${links === 1 ? "link" : "links"}`].join(" · ")}</p>
        <div className="mb-4 flex items-center justify-between gap-3 rounded-[8px] border border-field-line bg-warm-white px-3.5 py-3">
          <span>
            <span className="block text-[13px] font-medium text-warm-gray-900">{profile.searchable ? "Searchable by brands" : "Hidden from search"}</span>
            <span className="block text-xs text-warm-gray-600">{profile.searchable ? "Listed in the creator directory" : "Only brands you apply to see it"}</span>
          </span>
          <span className={`inline-flex h-6 shrink-0 items-center rounded-full px-2 text-xs font-medium ${profile.searchable ? "bg-[#E9F8EE] text-[#0F6B33]" : "bg-peach-100 text-warm-gray-700"}`}>{profile.searchable ? "On" : "Off"}</span>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/apply-profile" className={dashSecondary}>Edit profile</Link>
          <Link href={profile.searchable && profile.publicSlug ? `/ugc-creators/${profile.publicSlug}` : `/creator-profile/${profile.shareId}`} className={dashSecondary}>View shareable profile</Link>
        </div>
      </div>
    </section>
  );
}
