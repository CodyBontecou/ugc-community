import type { Metadata } from "next";
import { Search } from "lucide-react";
import { SitePage } from "@/components/showcase/page-shell";
import { openChipsBySlug } from "@/lib/job-board/availability";
import { boardBindings } from "@/lib/job-board/access";
import { communityFilters, directoryFilters, filterCreators, refineCreators, DIRECTORY_PLATFORMS, DIRECTORY_SORTS, MAX_RATE_OPTIONS, type CommunityFilters, type DirectoryPlatform } from "@/lib/job-board/creator-directory";
import { enrichCreators } from "@/lib/job-board/creator-listing";
import { CREATOR_GRID, CreatorCard } from "@/components/job-board/creator-card";
import { PORTFOLIO_FORMATS } from "@/lib/job-board/portfolio-shared";
import { isSignedOut } from "@/lib/public-site/signed-out";
import { OPEN_ITEMS } from "@/lib/public-site/list-lock";
import { ListLock } from "@/components/showcase/list-lock";
import { formatRate } from "@/lib/job-board/rates";
import { listPublicCreators } from "@/lib/job-board/profiles";

// The opt-in creator directory. Every creator here chose to be listed and searchable.
export const dynamic = "force-dynamic";

type Params = Promise<{ q?: string | string[]; platform?: string | string[]; format?: string | string[]; verified?: string | string[]; max?: string | string[]; sort?: string | string[] }>;

const PLATFORM_LABELS: Record<DirectoryPlatform, string> = { tiktok: "TikTok", instagram: "Instagram", youtube: "YouTube" };

export async function generateMetadata({ searchParams }: { searchParams: Params }): Promise<Metadata> {
  const creators = await listPublicCreators((await boardBindings()).JOB_BOARD, 1);
  const params = await searchParams;
  const { q, platform } = directoryFilters(params);
  const community = communityFilters(params);
  const refined = Boolean(community.formats.length || community.verified || community.maxRate || community.sort !== "verified");
  return {
    title: "UGC creators open to brand work — ugc.community",
    description: "Browse UGC creators who make short-form video for brands. Each profile lists niches, location, availability and work samples.",
    alternates: { canonical: "/ugc-creators" },
    // An empty directory is a thin page, and searches and filters repeat it; keep both out of the index.
    ...(creators.length && !q && !platform && !refined ? {} : { robots: { index: false, follow: true } }),
  };
}

function filterHref(q: string, platform: DirectoryPlatform | null, community?: CommunityFilters) {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (platform) params.set("platform", platform);
  if (community) {
    for (const format of community.formats) params.append("format", format);
    if (community.verified) params.set("verified", "1");
    if (community.maxRate) params.set("max", String(community.maxRate));
    // Always named: the default sort differs signed out.
    params.set("sort", community.sort);
  }
  const query = params.toString();
  return query ? `/ugc-creators?${query}#creators` : "/ugc-creators#creators";
}

export default async function CreatorsPage({ searchParams }: { searchParams: Params }) {
  const db = (await boardBindings()).JOB_BOARD;
  // Signed-out visitors see the newest few creators of any search (lib/public-site/list-lock.ts).
  const [all, params, locked] = await Promise.all([listPublicCreators(db), searchParams, isSignedOut()]);
  const filters = directoryFilters(params);
  const community = communityFilters(params, locked ? "recent" : "verified");
  const enriched = await enrichCreators(db, all);
  const creators = refineCreators(filterCreators(enriched, filters), community);
  const withoutVerified = community.verified ? refineCreators(filterCreators(enriched, filters), { ...community, verified: false }).length : 0;
  const shown = locked ? creators.slice(0, OPEN_ITEMS) : creators;
  const chips = await openChipsBySlug(db, shown.slice(0, 200).map(creator => creator.slug));
  const filtered = Boolean(filters.q || filters.platform || community.formats.length || community.verified || community.maxRate);
  const chip = (on: boolean) => `inline-flex h-9 items-center rounded-[8px] border px-3 text-[13px] ${on ? "border-ink bg-ink text-on-ink" : "border-field-line bg-surface text-warm-gray-700 hover:border-field-line-strong"}`;
  const box = "rounded-[12px] border border-field-line bg-surface p-7";

  return <SitePage><main>
    <section className="flex flex-wrap items-end justify-between gap-6 pb-8 pt-6">
      <div className="max-w-[640px]">
        <h1 className="mb-2 text-[clamp(2rem,5vw,3rem)] font-bold leading-[1.08] tracking-[-0.03em]">Your creator search starts here.</h1>
        <p className="text-base text-warm-gray-600">{all.length ? "Creators who make short-form video for brands and chose to list their profile. Search by niche or location, then post your brief so they can apply." : "Creators who make short-form video for brands list their profiles here. Post your brief now and creators can apply to it."}</p>
      </div>
      <div className="w-full max-w-[320px] rounded-[12px] border border-field-line bg-surface px-5 py-4">
        <p className="mb-0.5 text-[15px] font-semibold text-warm-gray-900">Are you a creator?</p>
        <p className="mb-1 text-sm text-warm-gray-600">Make a free profile and choose whether brands can find you here.</p>
        <a href="/apply-profile" className="inline-flex min-h-10 items-center text-sm font-medium text-warm-gray-900">Create your profile <span aria-hidden="true" className="ml-1">→</span></a>
      </div>
    </section>

    {all.length > 0 && <section className="pb-6">
      <form action="/ugc-creators#creators" role="search" aria-label="Search creators" className="flex flex-wrap items-center gap-2.5 rounded-[12px] border border-field-line bg-surface p-2 focus-within:border-field-line-strong">
        {filters.platform && <input type="hidden" name="platform" value={filters.platform} />}
        {params.sort && <input type="hidden" name="sort" value={community.sort} />}
        <label className="flex min-h-11 flex-[2_1_280px] items-center gap-2.5 px-2.5">
          <Search size={18} aria-hidden="true" className="shrink-0 text-warm-gray-500" />
          <span className="sr-only">Search by niche, name or location</span>
          <input type="search" name="q" enterKeyHint="search" defaultValue={filters.q} maxLength={100} placeholder="Search by niche, name or location" className="w-full bg-transparent text-base outline-none placeholder:text-warm-gray-500" />
        </label>
        <nav aria-label="Filter by platform" className="flex flex-wrap gap-1.5">
          <a href={filterHref(filters.q, null, community)} aria-current={filters.platform ? undefined : "page"} className={chip(!filters.platform)}>All platforms</a>
          {DIRECTORY_PLATFORMS.map(platform => <a key={platform} href={filterHref(filters.q, platform, community)} aria-current={filters.platform === platform ? "page" : undefined} className={chip(filters.platform === platform)}>{PLATFORM_LABELS[platform]}</a>)}
        </nav>
        <details className="basis-full border-t border-field-line px-2.5 pt-2" open={Boolean(community.formats.length || community.verified || community.maxRate)}>
          <summary className="flex min-h-10 cursor-pointer items-center text-sm font-medium text-warm-gray-800">More filters</summary>
          <div className="grid gap-5 pb-3 pt-2 md:grid-cols-[auto_1fr_auto]">
            <label className="flex items-start gap-2.5 text-sm"><input type="checkbox" name="verified" value="1" defaultChecked={community.verified} className="mt-0.5 size-4 accent-ink" />
              <span><span className="block font-medium text-warm-gray-900">Has verified work</span><span className="block text-xs text-warm-gray-600">Brands confirmed hiring them through ugc.community</span></span></label>
            <fieldset><legend className="mb-1.5 text-sm font-medium text-warm-gray-900">Video format</legend>
              <div className="flex flex-wrap gap-1.5">{PORTFOLIO_FORMATS.map(format => <label key={format} className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[8px] border border-field-line px-3 text-[13px] hover:border-field-line-strong has-[:checked]:border-ink has-[:checked]:bg-ink has-[:checked]:text-on-ink has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ink">
                <input type="checkbox" name="format" value={format} defaultChecked={community.formats.includes(format)} className="sr-only" />{format}</label>)}</div></fieldset>
            <label className="block text-sm font-medium text-warm-gray-900">Starting rate up to
              <select name="max" defaultValue={community.maxRate ?? ""} className="mt-1.5 block h-10 rounded-[8px] border border-field-line bg-surface px-2.5 text-[13px] font-normal hover:border-field-line-strong">
                <option value="">Any rate</option>{MAX_RATE_OPTIONS.map(value => <option key={value} value={value}>{formatRate(value)} per video</option>)}</select>
              <span className="mt-1 block text-xs font-normal text-warm-gray-600">Creators who hide rates are left out.</span></label>
          </div>
          <button type="submit" className="primary-action mb-2 inline-flex h-10 items-center rounded-[8px] px-4 text-[13px] font-bold">Show creators</button>
        </details>
      </form>
    </section>}

    <section id="creators" aria-label="Creators" className="scroll-mt-6">
      {all.length === 0
        ? <div className={box}><p className="font-medium text-warm-gray-900">No creators are listed yet.</p><p className="mt-2 text-sm text-warm-gray-600">Creators can add themselves from their <a href="/apply-profile" className="font-medium text-warm-gray-900 underline underline-offset-4">quick-apply profile</a>. Hiring? <a href="/post-job" className="font-medium text-warm-gray-900 underline underline-offset-4">Post a free brief</a> and creators can apply to it.</p></div>
        : <>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <p role="status" className="text-sm text-warm-gray-600"><span className="font-mono text-warm-gray-900">{creators.length}</span> {creators.length === 1 ? "creator" : "creators"}{filtered && <>. <a href="/ugc-creators#creators" className="font-medium text-warm-gray-900 underline underline-offset-4">Clear all filters</a></>}</p>
            <nav aria-label="Sort" className="flex flex-wrap items-center gap-1.5 text-sm"><span className="text-warm-gray-600">Sort</span>
              {(Object.entries(DIRECTORY_SORTS) as [CommunityFilters["sort"], string][]).map(([value, label]) => <a key={value} href={filterHref(filters.q, filters.platform, { ...community, sort: value })} aria-current={community.sort === value ? "page" : undefined}
                className="inline-flex h-8 items-center rounded-[8px] border border-transparent px-3 text-[13px] text-warm-gray-700 hover:border-field-line aria-[current=page]:border-field-line aria-[current=page]:bg-surface aria-[current=page]:font-bold aria-[current=page]:text-warm-gray-900">{label}</a>)}</nav>
          </div>
          {creators.length === 0
            ? <div className={box}><p className="font-medium text-warm-gray-900">No creators match all these filters</p>
              <p className="mt-2 text-sm text-warm-gray-600">{community.verified && withoutVerified ? `Try removing “Has verified work”. ${withoutVerified} ${withoutVerified === 1 ? "creator matches" : "creators match"} without it.` : <>Try another niche, format or rate, or <a href="/post-job" className="font-medium text-warm-gray-900 underline underline-offset-4">post your brief</a> and let creators come to you.</>}</p>
              <p className="mt-3 flex flex-wrap gap-2">{community.verified && withoutVerified > 0 && <a href={filterHref(filters.q, filters.platform, { ...community, verified: false })} className={chip(false)}>Remove “Has verified work”</a>}
                <a href="/ugc-creators#creators" className={chip(false)}>Clear all filters</a></p></div>
            : <ul className={CREATOR_GRID}>{shown.map(creator => <CreatorCard key={creator.slug} creator={creator} chip={chips.get(creator.slug)} />)}</ul>}
          {creators.length > shown.length && <ListLock total={creators.length} noun="creators" returnTo="/ugc-creators" className="mt-8" />}
        </>}
    </section>
  </main></SitePage>;
}
