import type { Metadata } from "next";
import { Search } from "lucide-react";
import { Navbar, Footer } from "@/components/landing";
import { openChipsBySlug } from "@/lib/job-board/availability";
import { creatorPlatforms, coverFor, nicheList } from "@/components/job-board/creator-display";
import { boardBindings } from "@/lib/job-board/access";
import { BadgeCheck } from "lucide-react";
import { communityFilters, directoryFilters, filterCreators, publicStartingRate, refineCreators, DIRECTORY_PLATFORMS, DIRECTORY_SORTS, MAX_RATE_OPTIONS, type CommunityFilters, type DirectoryPlatform } from "@/lib/job-board/creator-directory";
import { verifiedCounts } from "@/lib/job-board/collabs";
import { portfolioSummaries } from "@/lib/job-board/portfolio";
import { publicBrands } from "@/lib/job-board/profile-brand";
import { accentVars } from "@/lib/job-board/profile-brand-shared";
import { CreatorAvatar } from "@/components/job-board/creator-identity";
import { PORTFOLIO_FORMATS } from "@/lib/job-board/portfolio-shared";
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
    if (community.sort !== "verified") params.set("sort", community.sort);
  }
  const query = params.toString();
  return query ? `/ugc-creators?${query}#creators` : "/ugc-creators#creators";
}

export default async function CreatorsPage({ searchParams }: { searchParams: Params }) {
  const db = (await boardBindings()).JOB_BOARD;
  const all = await listPublicCreators(db);
  const params = await searchParams;
  const filters = directoryFilters(params);
  const community = communityFilters(params);
  // Portfolio and verified counts are extras: if they can't load, the directory still lists everyone.
  const ids = all.map(creator => creator.userId);
  const [summaries, verified, brands] = await Promise.all([
    portfolioSummaries(db, ids).catch(error => { console.error("Directory portfolios unavailable", error); return new Map() as Awaited<ReturnType<typeof portfolioSummaries>>; }),
    verifiedCounts(db, ids).catch(error => { console.error("Directory verified counts unavailable", error); return new Map<string, number>(); }),
    publicBrands(db, ids),
  ]);
  const enriched = all.map(creator => {
    const summary = summaries.get(creator.userId);
    return { ...creator, brand: brands.get(creator.userId) ?? null, extras: { verified: verified.get(creator.userId) ?? 0, videos: summary?.count ?? 0, formats: summary?.formats ?? [], thumbnails: summary?.thumbnails ?? [], publicRate: publicStartingRate(creator.profile) } };
  });
  const creators = refineCreators(filterCreators(enriched, filters), community);
  const withoutVerified = community.verified ? refineCreators(filterCreators(enriched, filters), { ...community, verified: false }).length : 0;
  const chips = await openChipsBySlug(db, creators.slice(0, 200).map(creator => creator.slug));
  const filtered = Boolean(filters.q || filters.platform || community.formats.length || community.verified || community.maxRate);
  const chip = (on: boolean) => `inline-flex h-9 items-center rounded-full border px-3.5 text-sm font-medium ${on ? "border-ink bg-ink text-on-ink" : "border-field-line bg-surface text-warm-gray-700 hover:bg-peach-100"}`;
  const box = "rounded-[12px] border border-field-line bg-surface p-7";

  return <div className="min-h-screen bg-warm-white"><Navbar /><main className="pb-24">
    <div className="border-b border-field-line bg-cream pt-14 md:pt-16"><div aria-hidden="true" className="h-0.5 sunset-fill" />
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
        {community.sort !== "verified" && <input type="hidden" name="sort" value={community.sort} />}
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
            <label className="flex items-start gap-2.5 text-sm"><input type="checkbox" name="verified" value="1" defaultChecked={community.verified} className="mt-0.5 size-4 accent-coral-dark" />
              <span><span className="block font-medium text-warm-gray-900">Has verified work</span><span className="block text-xs text-warm-gray-600">Brands confirmed hiring them through ugc.community</span></span></label>
            <fieldset><legend className="mb-1.5 text-sm font-medium text-warm-gray-900">Video format</legend>
              <div className="flex flex-wrap gap-1.5">{PORTFOLIO_FORMATS.map(format => <label key={format} className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-field-line px-3 text-[13px] has-[:checked]:border-ink has-[:checked]:bg-ink has-[:checked]:text-on-ink">
                <input type="checkbox" name="format" value={format} defaultChecked={community.formats.includes(format)} className="sr-only" />{format}</label>)}</div></fieldset>
            <label className="block text-sm font-medium text-warm-gray-900">Starting rate up to
              <select name="max" defaultValue={community.maxRate ?? ""} className="mt-1.5 block h-10 rounded-[8px] border border-field-line bg-surface px-2.5 text-sm font-normal">
                <option value="">Any rate</option>{MAX_RATE_OPTIONS.map(value => <option key={value} value={value}>{formatRate(value)} per video</option>)}</select>
              <span className="mt-1 block text-xs font-normal text-warm-gray-600">Creators who hide rates are left out.</span></label>
          </div>
          <button type="submit" className="mb-2 inline-flex h-10 items-center rounded-[8px] bg-ink px-4 text-sm font-semibold text-on-ink">Show creators</button>
        </details>
      </form>
    </section>}

    <section id="creators" aria-label="Creators" className={`mx-auto max-w-[1200px] scroll-mt-24 px-4 sm:px-6 ${all.length ? "" : "pt-8"}`}>
      {all.length === 0
        ? <div className={box}><p className="font-medium text-warm-gray-900">No creators are listed yet.</p><p className="mt-2 text-sm text-warm-gray-600">Creators can add themselves from their <a href="/apply-profile" className="font-medium text-warm-gray-900 underline underline-offset-4">quick-apply profile</a>. Hiring? <a href="/post-job" className="font-medium text-warm-gray-900 underline underline-offset-4">Post a free brief</a> and creators can apply to it.</p></div>
        : <>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <p role="status" className="text-sm text-warm-gray-600"><span className="font-mono text-warm-gray-900">{creators.length}</span> {creators.length === 1 ? "creator" : "creators"}{filtered && <>. <a href="/ugc-creators#creators" className="font-medium text-warm-gray-900 underline underline-offset-4">Clear all filters</a></>}</p>
            <nav aria-label="Sort" className="flex flex-wrap items-center gap-1.5 text-sm"><span className="text-warm-gray-600">Sort</span>
              {(Object.entries(DIRECTORY_SORTS) as [CommunityFilters["sort"], string][]).map(([value, label]) => <a key={value} href={filterHref(filters.q, filters.platform, { ...community, sort: value })} aria-current={community.sort === value ? "page" : undefined}
                className="inline-flex h-8 items-center rounded-full px-3 text-warm-gray-700 hover:bg-peach-100 aria-[current=page]:bg-peach-100 aria-[current=page]:font-medium aria-[current=page]:text-warm-gray-900">{label}</a>)}</nav>
          </div>
          {creators.length === 0
            ? <div className={box}><p className="font-medium text-warm-gray-900">No creators match all these filters</p>
              <p className="mt-2 text-sm text-warm-gray-600">{community.verified && withoutVerified ? `Try removing “Has verified work”. ${withoutVerified} ${withoutVerified === 1 ? "creator matches" : "creators match"} without it.` : <>Try another niche, format or rate, or <a href="/post-job" className="font-medium text-warm-gray-900 underline underline-offset-4">post your brief</a> and let creators come to you.</>}</p>
              <p className="mt-3 flex flex-wrap gap-2">{community.verified && withoutVerified > 0 && <a href={filterHref(filters.q, filters.platform, { ...community, verified: false })} className="inline-flex h-10 items-center rounded-[8px] border border-field-line px-3.5 text-sm font-medium">Remove “Has verified work”</a>}
                <a href="/ugc-creators#creators" className="inline-flex h-10 items-center rounded-[8px] border border-field-line px-3.5 text-sm font-medium">Clear all filters</a></p></div>
            : <ul className="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-5">{creators.map(({ profile, slug, extras, brand }) => {
              const platform = creatorPlatforms(profile)[0];
              const niche = nicheList(profile.niches)[0];
              const cover = brand?.header ? "" : brand?.accent ? "bg-[color-mix(in_srgb,var(--accent)_14%,#FFFFFF)] dark:bg-[color-mix(in_srgb,var(--accent-dark)_14%,#0A0A0A)]" : `bg-gradient-to-br ${coverFor(slug)} dark:opacity-80`;
              return <li key={slug}><a href={`/ugc-creators/${slug}`} style={accentVars(brand?.accent ?? null)} className="group flex h-full flex-col overflow-hidden rounded-[12px] border border-field-line bg-surface [overflow-wrap:anywhere] hover:border-field-line-strong">
                <div aria-hidden="true" className={`relative h-24 ${cover} ${brand?.accent ? "border-b-[3px] border-b-[var(--accent)] dark:border-b-[var(--accent-dark)]" : ""}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- From R2; the Worker has no image optimizer. */}
                  {brand?.header && <img src={brand.header} alt="" loading="lazy" className="absolute inset-0 size-full !h-full object-cover" />}
                  <CreatorAvatar name={profile.name} brand={brand} className="absolute -bottom-6 left-[18px] size-[52px] border-[3px] border-surface text-[15px]" />
                </div>
                <div className="flex flex-1 flex-col gap-2 px-[18px] pt-8 pb-[18px]">
                  <h2 className="text-[17px] font-semibold leading-snug tracking-[-0.01em] group-hover:underline">{profile.name}</h2>
                  <p className="text-sm leading-[1.45] text-warm-gray-600">{profile.headline}</p>
                  {extras.verified > 0 && <span className="inline-flex w-fit items-center gap-1 text-xs font-medium text-[#0F5C2E] dark:text-[#8FE0B5]"><BadgeCheck size={14} aria-hidden="true" />{extras.verified} verified {extras.verified === 1 ? "job" : "jobs"}</span>}
                  {/* eslint-disable-next-line @next/next/no-img-element -- Thumbnails from R2; the Worker has no image optimizer. */}
                  {extras.videos >= 3 && extras.thumbnails.length > 0 && <span aria-hidden="true" className="grid grid-cols-3 gap-1.5">{extras.thumbnails.map(src => <img key={src} src={src} alt="" loading="lazy" className="aspect-[9/13] w-full rounded-[6px] bg-peach-100 object-cover" />)}</span>}
                  {extras.formats.length > 0 && <span className="flex flex-wrap gap-1">{extras.formats.slice(0, 3).map(format => <span key={format} className="rounded-full bg-peach-100 px-2 py-0.5 text-[11px] text-warm-gray-700">{format}</span>)}</span>}
                  {(extras.videos > 0 || extras.publicRate) && <span className="flex items-center justify-between gap-2 text-[13px] text-warm-gray-600">{extras.videos > 0 ? <span>{extras.videos} {extras.videos === 1 ? "video" : "videos"}</span> : <span />}{extras.publicRate && <span>From <span className="font-mono font-medium text-warm-gray-900">{formatRate(extras.publicRate)}</span></span>}</span>}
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
