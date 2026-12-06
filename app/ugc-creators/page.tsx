import type { Metadata } from "next";
import { Search } from "lucide-react";
import { Navbar, Footer } from "@/components/landing";
import { openChipsBySlug } from "@/lib/job-board/availability";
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
  const chips = await openChipsBySlug((await boardBindings()).JOB_BOARD, creators.slice(0, 200).map(creator => creator.slug));
  const filtered = Boolean(filters.q || filters.platform);
  const chip = (on: boolean) => `inline-flex h-9 items-center rounded-full border px-3.5 text-sm font-medium ${on ? "border-ink bg-ink text-on-ink" : "border-field-line bg-surface text-warm-gray-700 hover:bg-peach-100"}`;
  const box = "rounded-[12px] border border-field-line bg-surface p-7";

  return <div className="min-h-screen bg-warm-white"><Navbar /><main className="pb-24">
    <div className="border-b border-field-line bg-cream pt-14 md:pt-16"><div aria-hidden="true" className="h-0.5 bg-[linear-gradient(120deg,#FFC65C_0%,#FF9A8B_50%,#FF6B95_100%)]" />
    <section className="mx-auto flex max-w-[1200px] flex-wrap items-end justify-between gap-6 px-4 pb-8 pt-10 sm:px-6 sm:pt-14">
      <div className="max-w-[640px]">
        <h1 className="mb-2 text-[clamp(2.25rem,5vw,3rem)] leading-[1.05] tracking-[-0.045em]">Your creator search <span className="gradient-text">starts here.</span></h1>
        <p className="text-base text-warm-gray-600">{all.length ? "Creators who make short-form video for brands and chose to list their profile. Search by niche or location, then post your brief so they can apply." : "Creators who make short-form video for brands list their profiles here. Post your brief now and creators can apply to it."}</p>
      </div>
      <div className="w-full max-w-[320px] rounded-[12px] border border-field-line bg-surface px-5 py-4">
        <p className="mb-0.5 text-[15px] font-semibold text-warm-gray-900">Are you a creator?</p>
        <p className="mb-1 text-sm text-warm-gray-600">Make a free profile and choose whether brands can find you here.</p>
        <a href="/apply-profile" className="inline-flex min-h-10 items-center text-sm font-medium text-warm-gray-900">Create your profile <span aria-hidden="true" className="ml-1">→</span></a>
      </div>
    </section></div>

    {all.length > 0 && <section className="mx-auto max-w-[1200px] px-4 pb-6 pt-8 sm:px-6">
      <form action="/ugc-creators#creators" role="search" aria-label="Search creators" className="flex flex-wrap items-center gap-2.5 rounded-[12px] border border-field-line bg-surface p-2 focus-within:border-field-line-strong">
        {filters.platform && <input type="hidden" name="platform" value={filters.platform} />}
        <label className="flex min-h-11 flex-[2_1_280px] items-center gap-2.5 px-2.5">
          <Search size={18} aria-hidden="true" className="shrink-0 text-warm-gray-500" />
          <span className="sr-only">Search by niche, name or location</span>
          <input type="search" name="q" enterKeyHint="search" defaultValue={filters.q} maxLength={100} placeholder="Search by niche, name or location" className="w-full bg-transparent text-base outline-none placeholder:text-warm-gray-500" />
        </label>
        <nav aria-label="Filter by platform" className="flex flex-wrap gap-1.5">
          <a href={filterHref(filters.q, null)} aria-current={filters.platform ? undefined : "page"} className={chip(!filters.platform)}>All platforms</a>
          {DIRECTORY_PLATFORMS.map(platform => <a key={platform} href={filterHref(filters.q, platform)} aria-current={filters.platform === platform ? "page" : undefined} className={chip(filters.platform === platform)}>{PLATFORM_LABELS[platform]}</a>)}
        </nav>
      </form>
    </section>}

    <section id="creators" aria-label="Creators" className={`mx-auto max-w-[1200px] scroll-mt-24 px-4 sm:px-6 ${all.length ? "" : "pt-8"}`}>
      {all.length === 0
        ? <div className={box}><p className="font-medium text-warm-gray-900">No creators are listed yet.</p><p className="mt-2 text-sm text-warm-gray-600">Creators can add themselves from their <a href="/apply-profile" className="font-medium text-warm-gray-900 underline underline-offset-4">quick-apply profile</a>. Hiring? <a href="/post-job" className="font-medium text-warm-gray-900 underline underline-offset-4">Post a free brief</a> and creators can apply to it.</p></div>
        : <>
          {filtered && <p role="status" className="mb-4 text-sm text-warm-gray-600">{creators.length === 1 ? "1 creator matches" : `${creators.length} creators match`}. <a href="/ugc-creators#creators" className="font-medium text-warm-gray-900 underline underline-offset-4">Clear search</a></p>}
          {creators.length === 0
            ? <div className={box}><p className="font-medium text-warm-gray-900">No creators match that search.</p><p className="mt-2 text-sm text-warm-gray-600">Try another niche or platform, or <a href="/post-job" className="font-medium text-warm-gray-900 underline underline-offset-4">post your brief</a> and let creators come to you.</p></div>
            : <ul className="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-5">{creators.map(({ profile, slug }) => {
              const platform = creatorPlatforms(profile)[0];
              const niche = nicheList(profile.niches)[0];
              return <li key={slug}><a href={`/ugc-creators/${slug}`} className="group flex h-full flex-col overflow-hidden rounded-[12px] border border-field-line bg-surface [overflow-wrap:anywhere] hover:border-field-line-strong">
                <div aria-hidden="true" className={`relative h-24 bg-gradient-to-br ${coverFor(slug)} dark:opacity-80`}>
                  <span className="absolute -bottom-6 left-[18px] flex size-[52px] items-center justify-center rounded-full border-[3px] border-surface bg-[#FFE7A3] text-[15px] font-semibold text-[#7A3412]">{creatorInitials(profile.name)}</span>
                </div>
                <div className="flex flex-1 flex-col gap-2 px-[18px] pt-8 pb-[18px]">
                  <h2 className="text-[17px] font-semibold leading-snug tracking-[-0.01em] group-hover:underline">{profile.name}</h2>
                  <p className="text-sm leading-[1.45] text-warm-gray-600">{profile.headline}</p>
                  {chips.get(slug) && <span className="inline-flex h-[26px] w-fit items-center gap-1.5 rounded-full bg-[#FFF1EA] px-2.5 text-xs font-medium dark:bg-[#2A1C18]"><span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-[#FF6B95]" />{chips.get(slug)}</span>}
                  {profile.availability && <p className="flex items-center gap-2 text-[13px] text-[#0F6B33] dark:text-[#8FE0B5]"><span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-[#2F9E68]" />{profile.availability}</p>}
                  {(platform || niche || profile.location) && <p className="mt-auto flex flex-wrap gap-1.5 pt-1 text-xs font-medium">
                    {platform && <span className="rounded-full border border-field-line px-2.5 py-1 text-warm-gray-800">{platform.label}</span>}
                    {niche && <span className="rounded-full bg-peach-100 px-2.5 py-1 capitalize text-warm-gray-800">{niche}</span>}
                    {profile.location && <span className="rounded-full px-1 py-1 font-normal text-warm-gray-600">{profile.location}</span>}
                  </p>}
                </div>
              </a></li>;
            })}</ul>}
        </>}
    </section>
  </main><Footer /></div>;
}
