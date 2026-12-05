import type { Metadata } from "next";
import { Search } from "lucide-react";
import { Navbar, Footer, BackgroundBlobs } from "@/components/landing";
import { creatorInitials, creatorPlatforms, coverFor, nicheList } from "@/components/job-board/creator-display";
import { boardBindings } from "@/lib/job-board/access";
import { directoryFilters, filterCreators, DIRECTORY_PLATFORMS, type DirectoryPlatform } from "@/lib/job-board/creator-directory";
import { listPublicCreators } from "@/lib/job-board/profiles";

// The opt-in creator directory. Every creator here chose to be listed and searchable.
export const dynamic = "force-dynamic";

type Params = Promise<{ q?: string | string[]; platform?: string | string[] }>;

const PLATFORM_LABELS: Record<DirectoryPlatform, string> = { tiktok: "TikTok", instagram: "Instagram", youtube: "YouTube" };

export async function generateMetadata({ searchParams }: { searchParams: Params }): Promise<Metadata> {
  const creators = await listPublicCreators((await boardBindings()).JOB_BOARD, 1);
  const { q, platform } = directoryFilters(await searchParams);
  return {
    title: "UGC creators open to brand work — ugc.community",
    description: "Browse UGC creators who make short-form video for brands. Each profile lists niches, location, availability and work samples.",
    alternates: { canonical: "/ugc-creators" },
    // An empty directory is a thin page, and searches and filters repeat it; keep both out of the index.
    ...(creators.length && !q && !platform ? {} : { robots: { index: false, follow: true } }),
  };
}

function filterHref(q: string, platform: DirectoryPlatform | null) {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (platform) params.set("platform", platform);
  const query = params.toString();
  return query ? `/ugc-creators?${query}#creators` : "/ugc-creators#creators";
}

export default async function CreatorsPage({ searchParams }: { searchParams: Params }) {
  const all = await listPublicCreators((await boardBindings()).JOB_BOARD);
  const filters = directoryFilters(await searchParams);
  const creators = filterCreators(all, filters);
  const filtered = Boolean(filters.q || filters.platform);
  const chip = (on: boolean) => `inline-flex min-h-11 items-center rounded-full border-[1.5px] px-4 text-sm font-medium ${on ? "border-ink bg-ink text-on-ink" : "border-field-line bg-surface text-warm-gray-700 hover:bg-peach-100"}`;

  return <div className="relative min-h-screen overflow-hidden"><BackgroundBlobs /><Navbar /><main className="relative z-[1] pt-28 pb-24 sm:pt-36">
    <section className="container flex max-w-6xl flex-wrap items-end justify-between gap-8 pb-8">
      <div className="max-w-[640px]">
        <p className="mb-3 text-[13px] font-semibold uppercase tracking-[0.14em] text-clay">UGC creators</p>
        <h1 className="mb-3.5 text-[clamp(2.75rem,7vw,4.5rem)] leading-none tracking-[-0.02em]">Your creator search <em className="gradient-text">starts here.</em></h1>
        <p className="text-base text-warm-gray-600 sm:text-lg">Creators who make short-form video for brands and chose to list their profile. Search by niche or location, then post your brief so they can apply.</p>
      </div>
      <div className="sunset-wash w-full max-w-[320px] rounded-[22px] px-6 py-5">
        <p className="mb-1 font-semibold text-warm-gray-900">Are you a creator?</p>
        <p className="mb-3 text-sm text-warm-gray-700">Make a free profile and choose whether brands can find you here.</p>
        <a href="/apply-profile" className="inline-flex min-h-11 items-center text-sm font-semibold text-clay hover:underline">Create your profile →</a>
      </div>
    </section>

    {all.length > 0 && <section className="container max-w-6xl pb-6">
      <form action="/ugc-creators#creators" role="search" aria-label="Search creators" className="flex flex-wrap items-center gap-2.5 rounded-[22px] border border-peach-200 bg-surface p-2.5 shadow-[0_16px_40px_rgba(184,67,46,0.08)] dark:shadow-none">
        {filters.platform && <input type="hidden" name="platform" value={filters.platform} />}
        <label className="flex min-h-12 flex-[2_1_280px] items-center gap-2.5 px-3">
          <Search size={20} aria-hidden="true" className="shrink-0 text-clay" />
          <span className="sr-only">Search by niche, name or location</span>
          <input type="search" name="q" enterKeyHint="search" defaultValue={filters.q} maxLength={100} placeholder="Search by niche, name or location" className="w-full bg-transparent text-base outline-none placeholder:text-warm-gray-500" />
        </label>
        <nav aria-label="Filter by platform" className="flex flex-wrap gap-1.5">
          <a href={filterHref(filters.q, null)} aria-current={filters.platform ? undefined : "page"} className={chip(!filters.platform)}>All platforms</a>
          {DIRECTORY_PLATFORMS.map(platform => <a key={platform} href={filterHref(filters.q, platform)} aria-current={filters.platform === platform ? "page" : undefined} className={chip(filters.platform === platform)}>{PLATFORM_LABELS[platform]}</a>)}
        </nav>
      </form>
    </section>}

    <section id="creators" aria-label="Creators" className="container max-w-6xl scroll-mt-28">
      {all.length === 0
        ? <div className="rounded-[28px] border border-peach-200 bg-surface p-8"><p className="text-warm-gray-700">No creators are listed yet.</p><p className="mt-2 text-sm text-warm-gray-600">Creators can add themselves from their <a href="/apply-profile" className="font-semibold text-clay underline underline-offset-4">quick-apply profile</a>.</p></div>
        : <>
          {filtered && <p role="status" className="mb-4 text-sm text-warm-gray-600">{creators.length === 1 ? "1 creator matches" : `${creators.length} creators match`}. <a href="/ugc-creators#creators" className="font-semibold text-clay underline underline-offset-4">Clear search</a></p>}
          {creators.length === 0
            ? <div className="rounded-[28px] border border-peach-200 bg-surface p-8"><p className="text-warm-gray-700">No creators match that search.</p><p className="mt-2 text-sm text-warm-gray-600">Try another niche or platform, or <a href="/post-job" className="font-semibold text-clay underline underline-offset-4">post your brief</a> and let creators come to you.</p></div>
            : <ul className="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-5">{creators.map(({ profile, slug }) => {
              const platform = creatorPlatforms(profile)[0];
              const niche = nicheList(profile.niches)[0];
              return <li key={slug}><a href={`/ugc-creators/${slug}`} className="group flex h-full flex-col overflow-hidden rounded-3xl border border-peach-200 bg-surface shadow-[0_4px_18px_rgba(26,22,20,0.04)] [overflow-wrap:anywhere] hover:border-field-line-strong">
                <div aria-hidden="true" className={`relative h-32 bg-gradient-to-br ${coverFor(slug)} dark:opacity-80`}>
                  <span className="absolute -bottom-6 left-[18px] flex size-[52px] items-center justify-center rounded-full border-[3px] border-surface bg-ink text-[15px] font-bold text-on-ink">{creatorInitials(profile.name)}</span>
                </div>
                <div className="flex flex-1 flex-col gap-2 px-[18px] pt-8 pb-[18px]">
                  <h2 className="font-[family-name:var(--font-body)] text-[17px] font-semibold leading-snug group-hover:underline">{profile.name}</h2>
                  <p className="text-sm leading-[1.45] text-warm-gray-600">{profile.headline}</p>
                  {profile.availability && <p className="flex items-center gap-2 text-[13px] font-medium text-success"><span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-[#2F9E68]" />{profile.availability}</p>}
                  {(platform || niche || profile.location) && <p className="mt-auto flex flex-wrap gap-1.5 pt-1 text-xs font-medium">
                    {platform && <span className={`rounded-lg px-2.5 py-1 ${platform.tone}`}>{platform.label}</span>}
                    {niche && <span className="rounded-lg bg-butter-soft px-2.5 py-1 text-amber-deep">{niche}</span>}
                    {profile.location && <span className="rounded-lg border border-peach-200 px-2.5 py-1 text-warm-gray-700">{profile.location}</span>}
                  </p>}
                </div>
              </a></li>;
            })}</ul>}
        </>}
    </section>
  </main><Footer /></div>;
}
