import type { CSSProperties } from "react";
import { BadgeCheck, ChevronRight } from "lucide-react";
import type { ShowcaseJob, homeShowcase } from "@/lib/job-board/showcase";
import { brandSwatch, heroStats, oneLiner, payFigure, totalLabel, videosLabel } from "@/lib/job-board/showcase-display";
import { isFeatured } from "@/lib/job-board/featured-terms";
import { isNew } from "@/lib/job-board/freshness";
import { NICHES, PLATFORM_TAGS, TAG_INFO, tagPath } from "@/lib/job-board/tags";
import { EmptyBoard } from "@/components/job-board/feed-view";
import { CompanyLogo } from "@/components/job-board/company-logo";
import { FAQ } from "@/components/landing/faq";
import { CreatorAvatar } from "@/components/job-board/creator-identity";
import { nicheList } from "@/components/job-board/creator-display";
import { CreatorSocials } from "@/components/job-board/creator-socials";
import { accentVars } from "@/lib/job-board/profile-brand-shared";
import type { homeCreators } from "@/lib/public-site/creators";
import { SearchBar, ShellFooter } from "./shell-footer";

/**
 * The homepage in TrustMRR's layout (trustmrr.com, checked 2026-12-07): logo and headline centered with search, two
 * rows of four compact cards, then the ranked table in a card with two select menus. Plain markup for the Worker.
 */
type Showcase = Awaited<ReturnType<typeof homeShowcase>>;
type Creators = Awaited<ReturnType<typeof homeCreators>>;

/** The brand's logo when it uploaded one, else its first letter on its swatch color (components/job-board/company-logo.tsx). */
export function BrandTile({ company, logo, size = 32, round = false, eager = false }: { company: string; logo?: string | null; size?: number; round?: boolean; eager?: boolean }) {
  return <CompanyLogo company={company} file={logo} size={size} round={round} eager={eager} />;
}

/** The corner tab ("FOR SALE" on TrustMRR). */
function CornerTab({ job, now }: { job: ShowcaseJob; now: string }) {
  const tab = isFeatured(job, now) ? ["FEATURED", "bg-[#FFE7A3] text-[#7A3412] dark:bg-[#3A2A0E] dark:text-[#F5B83D]"]
    : isNew(job.published_at) ? ["NEW", "bg-[#DDF3E6] text-[#1F5A3D] dark:bg-[#12271C] dark:text-[#6BD19A]"]
    : job.compensation_type === "cash" ? ["PAID", "bg-peach-100 text-warm-gray-700 dark:bg-[#262626] dark:text-[#A1A1A1]"] : null;
  return tab ? <span className={`absolute right-0 top-0 rounded-bl-[8px] rounded-tr-[9px] px-2 py-1 text-[9px] font-bold tracking-[0.04em] ${tab[1]}`}>{tab[0]}</span> : null;
}

const tinted = (job: ShowcaseJob, now: string) => {
  if (!isFeatured(job, now)) return undefined;
  const s = brandSwatch(job.company);
  return { "--tint": s.tint, "--tint-dark": s.tintDark, "--edge": s.edge, "--edge-dark": s.edgeDark } as CSSProperties;
};

export function JobCard({ job, now, position, fluid = false }: { job: ShowcaseJob; now: string; position?: number; fluid?: boolean }) {
  const pay = payFigure(job), style = tinted(job, now);
  return <li data-analytics-job-id={job.id} data-analytics-position={position} data-featured={isFeatured(job, now) || undefined} className={fluid ? "min-w-0" : "w-[72%] max-w-[260px] shrink-0 snap-start @lg:w-auto @lg:max-w-none"}>
    <a href={`/jobs/${job.id}`} style={style} className={`relative flex h-full flex-col gap-3 rounded-[10px] border p-3 transition-colors hover:border-warm-gray-400 ${style ? "border-[var(--edge)] bg-[var(--tint)] dark:border-[var(--edge-dark)] dark:bg-[var(--tint-dark)]" : "border-field-line bg-surface"}`}>
      <CornerTab job={job} now={now} />
      <span className="flex min-w-0 items-start gap-2.5 pr-10 pt-1">
        <BrandTile company={job.company} logo={job.company_logo} />
        <span className="min-w-0">
          <span className="line-clamp-2 min-h-[2.6em] text-[13px] font-bold leading-[1.3]">{job.title}</span>
          <span className="mt-0.5 block truncate text-[11px] text-warm-gray-600">{job.company}</span>
        </span>
      </span>
      <span className="grid grid-cols-3 text-center">
        {[["PER VIDEO", pay.numeric ? pay.value : "—"], ["VIDEOS", videosLabel(job)], ["TOTAL", totalLabel(job)]].map(([term, value]) => <span key={term} className="min-w-0">
          <span className="block text-[9px] font-medium tracking-[0.04em] text-warm-gray-500">{term}</span>
          <span className="block truncate text-[14px] font-bold tabular-nums">{value}</span>
        </span>)}
      </span>
    </a>
  </li>;
}

function Row({ title, href, jobs, now, start }: { title: string; href: string; jobs: ShowcaseJob[]; now: string; start: number }) {
  if (!jobs.length) return null;
  return <section className="mt-8 @container" aria-label={title}>
    <div className="mb-2.5 flex items-center justify-between gap-4 text-[13px]">
      <h2 className="font-medium text-warm-gray-600">{title}</h2>
      <a href={href} className="inline-flex min-h-8 items-center gap-0.5 text-warm-gray-600 hover:text-warm-gray-900">View all<ChevronRight size={14} aria-hidden="true" /></a>
    </div>
    <ul className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-1 scrollbar-hide @lg:mx-0 @lg:grid @lg:grid-cols-2 @lg:overflow-visible @lg:px-0 @4xl:grid-cols-4">
      {jobs.slice(0, 4).map((job, i) => <JobCard key={job.id} job={job} now={now} position={start + i} />)}
    </ul>
  </section>;
}

/** A creator in the homepage's card rows, the JobCard's shape: who, what they make, and their social links. */
function CreatorMiniCard({ creator: { profile, slug, brand, verified } }: { creator: Creators["creators"][number] }) {
  const niche = nicheList(profile.niches)[0];
  return <li className="w-[72%] max-w-[260px] shrink-0 snap-start @lg:w-auto @lg:max-w-none">
    <div style={accentVars(brand.accent)} className="group relative flex h-full flex-col gap-3 rounded-[10px] border border-field-line bg-surface p-3 transition-colors hover:border-warm-gray-400">
      {verified > 0 && <span className="absolute right-0 top-0 rounded-bl-[8px] rounded-tr-[9px] bg-[#DDF3E6] px-2 py-1 text-[9px] font-bold tracking-[0.04em] text-[#1F5A3D] dark:bg-[#12271C] dark:text-[#6BD19A]">VERIFIED</span>}
      <span className="flex min-w-0 items-start gap-2.5 pr-10 pt-1">
        <CreatorAvatar name={profile.name} brand={brand} seed={profile.name} className="size-8 text-[11px]" />
        <span className="min-w-0">
          <a href={`/ugc-creators/${slug}`} className="line-clamp-2 min-h-[2.6em] text-[13px] font-bold leading-[1.3] after:absolute after:inset-0 group-hover:underline group-hover:underline-offset-4">{profile.name}</a>
          <span className="mt-0.5 block truncate text-[11px] capitalize text-warm-gray-600">{[niche, profile.location].filter(Boolean).join(" · ") || profile.headline}</span>
        </span>
      </span>
      <CreatorSocials profile={profile} className="mt-auto" />
    </div>
  </li>;
}

function CreatorRow({ title, href, creators }: { title: string; href: string; creators: Creators["creators"] }) {
  if (!creators.length) return null;
  return <section className="mt-8 @container" aria-label={title}>
    <div className="mb-2.5 flex items-center justify-between gap-4 text-[13px]">
      <h2 className="font-medium text-warm-gray-600">{title}</h2>
      <a href={href} className="inline-flex min-h-8 items-center gap-0.5 text-warm-gray-600 hover:text-warm-gray-900">View all<ChevronRight size={14} aria-hidden="true" /></a>
    </div>
    <ul className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-1 scrollbar-hide @lg:mx-0 @lg:grid @lg:grid-cols-2 @lg:overflow-visible @lg:px-0 @4xl:grid-cols-4">
      {creators.slice(0, 4).map(creator => <CreatorMiniCard key={creator.slug} creator={creator} />)}
    </ul>
  </section>;
}

const select = "h-10 appearance-none rounded-[8px] border border-field-line bg-surface pl-3 pr-8 text-[13px] text-warm-gray-900 hover:border-field-line-strong bg-[url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%23888' stroke-width='2'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")] bg-[length:12px] bg-[position:right_10px_center] bg-no-repeat";

/**
 * Every open job in a card, TrustMRR's table look. Paid (Featured) listings are pinned at the top, tinted and unnumbered;
 * the rest are numbered in date order, newest first. The platform menu submits on change (a button covers no-script).
 */
/** The # column of a pinned row: a pin, read as "Featured". */
const PinIcon = () => <svg role="img" aria-label="Featured" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="mx-auto"><path d="M12 17v5" /><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z" /></svg>;

export function TopTable({ data, creators = null, now, start = 9 }: { data: Showcase; creators?: Creators | null; now: string; start?: number }) {
  const { platform } = data.options;
  const pinned = data.feed.filter(job => isFeatured(job, now)).length;
  const cols = "grid grid-cols-[28px_minmax(0,1fr)_auto] items-center gap-3 @2xl:grid-cols-[36px_minmax(0,1.5fr)_minmax(0,1fr)_110px_80px] @2xl:gap-4";
  return <section aria-labelledby="top-heading" data-email-modal-trigger="" className="mt-12 rounded-[14px] @container border border-field-line bg-surface pb-2 pt-4">
    <div className="flex flex-wrap items-center justify-between gap-3 px-4 pb-4 sm:px-6">
      <h2 id="top-heading" className="sr-only"><span data-home-panel="jobs">Latest UGC jobs</span><span data-home-panel="creators">UGC creators</span></h2>
      {/* No script, no toggle: the plain title shows instead, and the links under the search lead to the creators. */}
      <p aria-hidden="true" className="home-view-fallback text-[16px] font-bold">Latest UGC jobs</p>
      <ViewToggle jobs={data.total} creators={creators?.total} />
      <form data-home-panel="jobs" action="/#top-heading" method="get" data-autosubmit="" className="flex w-full gap-2 @lg:w-auto">
        <label className="min-w-0 flex-1"><span className="sr-only">Platform</span><select name="platform" defaultValue={platform} className={`w-full ${select}`}><option value="">All platforms</option>{PLATFORM_TAGS.map(tag => <option key={tag} value={tag}>{TAG_INFO[tag].label}</option>)}</select></label>
        <noscript><button type="submit" className="h-10 rounded-[8px] border border-field-line px-3 text-[13px]">Show</button></noscript>
      </form>
      <a data-home-panel="creators" href="/ugc-creators" className="inline-flex h-10 items-center gap-0.5 rounded-[8px] border border-field-line px-3 text-[13px] text-warm-gray-700 hover:border-field-line-strong hover:text-warm-gray-900">Search and filter<ChevronRight size={14} aria-hidden="true" /></a>
    </div>
    <div data-home-panel="jobs">
    <div aria-hidden="true" className={`${cols} mx-4 border-b border-field-line pb-3 text-[13px] font-medium sm:mx-6`}>
      <span className="text-center">#</span><span>Job</span><span className="hidden @2xl:block">Brand</span><span className="text-right">Pay per video</span><span className="hidden text-right @2xl:block">Videos</span>
    </div>
    <ol aria-label="UGC jobs: Featured first, then newest first">
      {data.feed.slice(0, 100).map((job, i) => {
        const pay = payFigure(job), featured = i < pinned, swatch = brandSwatch(job.company);
        return <li key={job.id} data-analytics-job-id={job.id} data-analytics-position={start + i} data-featured={featured || undefined}
          className={featured ? "bg-[var(--tint)] dark:bg-[var(--tint-dark)]" : undefined} style={featured ? { "--tint": swatch.tint, "--tint-dark": swatch.tintDark } as CSSProperties : undefined}>
          <a href={`/jobs/${job.id}`} className={`group ${cols} mx-4 border-b border-field-line py-3 sm:mx-6`}>
            <span className="text-center text-[14px] tabular-nums text-warm-gray-700">{featured ? <PinIcon /> : i - pinned + 1}</span>
            <span className="flex min-w-0 items-center gap-3">
              <BrandTile company={job.company} logo={job.company_logo} size={36} />
              <span className="min-w-0">
                <span className="flex min-w-0 items-center gap-2"><span className="truncate text-[14px] font-bold group-hover:underline group-hover:underline-offset-4">{job.title}</span>{featured && <span className="shrink-0 rounded-[4px] bg-[#FFE7A3] px-1.5 py-0.5 text-[9px] font-bold text-[#7A3412] dark:bg-[#3A2A0E] dark:text-[#F5B83D]">FEATURED</span>}</span>
                <span className="block truncate text-[12px] text-warm-gray-600"><span className="@2xl:hidden">{job.company} · </span>{oneLiner(job)}</span>
              </span>
            </span>
            <span className="hidden min-w-0 items-center gap-2 @2xl:flex"><BrandTile company={job.company} logo={job.company_logo} size={24} round /><span className="truncate text-[14px]">{job.company}</span></span>
            <span className={`text-right tabular-nums ${pay.numeric ? "text-[15px] font-bold" : "text-[12px] text-warm-gray-600"}`}>{pay.value}</span>
            <span className="hidden text-right text-[14px] tabular-nums text-warm-gray-600 @2xl:block">{videosLabel(job)}</span>
          </a>
        </li>;
      })}
    </ol>
    </div>
    <div data-home-panel="creators"><CreatorsTable data={creators} /></div>
  </section>;
}

/**
 * The same table for creators, in the directory's default order (most verified jobs first): who they are, what they
 * make, where, and links to their TikTok, Instagram and YouTube.
 */
function CreatorsTable({ data }: { data: Creators | null }) {
  const note = "mx-4 border-t border-field-line px-1 py-10 text-center text-[13px] text-warm-gray-600 sm:mx-6";
  const join = <a href="/apply-profile" className="font-medium text-warm-gray-900 underline underline-offset-4">Create your free profile</a>;
  if (!data) return <p role="alert" className={note}>Creators are temporarily unavailable. <a href="/ugc-creators" className="font-medium text-warm-gray-900 underline underline-offset-4">Open the creator directory</a>.</p>;
  if (!data.total) return <p className={note}>No creators are listed yet. Are you a creator? {join}.</p>;
  // Its own columns: the jobs table's pay and videos become one Socials column, fixed at three logos' width (3 × 28px
  // + 2 × 6px) so the columns line up whether a creator links one platform or three.
  const cols = "grid grid-cols-[28px_minmax(0,1fr)_96px] items-center gap-3 @2xl:grid-cols-[36px_minmax(0,1.5fr)_minmax(0,1fr)_96px] @2xl:gap-4";
  return <>
    <div aria-hidden="true" className={`${cols} mx-4 border-b border-field-line pb-3 text-[13px] font-medium sm:mx-6`}>
      <span className="text-center">#</span><span>Creator</span><span className="hidden @2xl:block">Niche</span><span className="text-right">Socials</span>
    </div>
    <ol aria-label="UGC creators: most verified jobs first">
      {data.creators.map(({ profile, slug, brand, verified }, i) => {
        const niche = nicheList(profile.niches)[0];
        // The row is a grid, not one big link: the name's link stretches over it, the social logos sit above.
        return <li key={slug} style={accentVars(brand.accent)} className={`group relative ${cols} mx-4 border-b border-field-line py-3 hover:bg-warm-white/40 sm:mx-6`}>
          <span className="text-center text-[14px] tabular-nums text-warm-gray-700">{i + 1}</span>
          <span className="flex min-w-0 items-center gap-3">
            <CreatorAvatar name={profile.name} brand={brand} seed={profile.name} className="size-9 text-[12px]" />
            <span className="min-w-0">
              <span className="flex min-w-0 items-center gap-2">
                <a href={`/ugc-creators/${slug}`} className="truncate text-[14px] font-bold after:absolute after:inset-0 group-hover:underline group-hover:underline-offset-4">{profile.name}</a>
                {verified > 0 && <span className="inline-flex shrink-0 items-center gap-0.5 text-[11px] font-medium text-[#0F5C2E] dark:text-[#8FE0B5]"><BadgeCheck size={13} aria-hidden="true" />{verified} verified</span>}
              </span>
              <span className="block truncate text-[12px] text-warm-gray-600">{profile.headline}</span>
            </span>
          </span>
          <span className="hidden min-w-0 flex-col @2xl:flex"><span className="truncate text-[14px] capitalize">{niche || "—"}</span>{profile.location && <span className="truncate text-[12px] text-warm-gray-600">{profile.location}</span>}</span>
          <CreatorSocials profile={profile} className="justify-end text-right" />
        </li>;
      })}
    </ol>
    <p className="mx-4 px-1 pt-3 text-[13px] text-warm-gray-600 sm:mx-6">Are you a creator? {join} and choose whether brands can find you here.</p>
  </>;
}

/**
 * Jobs or creators: text tabs in the table's header. The choice also switches the card rows above the table. lib/home-view.ts remembers the choice and sets
 * data-home-view on <html> before paint; app/globals.css shows the matching panel and highlights the matching button,
 * so the first paint is already right. The script also sets aria-pressed before React hydrates, hence suppressHydrationWarning
 * on the buttons (Next pages; the Worker page is never hydrated). Without the script the control stays hidden and the links below lead to both lists.
 */
function ViewToggle({ jobs, creators }: { jobs?: number; creators?: number }) {
  const count = (n?: number) => n === undefined ? null : <span className="home-view-count text-[11px] tabular-nums">{n}</span>;
  const button = "home-view-choice inline-flex h-8 items-center gap-1.5 text-[13px] font-medium transition-colors";
  return <div role="group" aria-label="Show jobs or creators" className="home-view-toggle items-center gap-5">
    <button type="button" data-home-view-choice="jobs" suppressHydrationWarning className={button}>Jobs{count(jobs)}</button>
    <button type="button" data-home-view-choice="creators" suppressHydrationWarning className={button}>Creators{count(creators)}</button>
  </div>;
}

/** The open board in a line under the headline, live from D1; stats too small to help are left out (showcase-display.ts). */
function HeroStats({ stats }: { stats?: Showcase["stats"] }) {
  const line = heroStats(stats);
  if (!line.length) return null;
  // Phones wrap the line, so the dots go below sm: a dot at the end of a wrapped line reads as a stray mark.
  return <p data-exp-show="variant" className="mt-4 flex flex-wrap justify-center gap-x-4 gap-y-1 font-mono text-[13px] text-warm-gray-600 sm:gap-x-3.5">
    {line.map((stat, i) => <span key={stat.after || stat.before} className="contents">
      {i > 0 && <span aria-hidden="true" className="max-sm:hidden">·</span>}
      <span>{stat.before && `${stat.before} `}<strong className="font-bold text-warm-gray-900 tabular-nums">{stat.value}</strong>{stat.after && ` ${stat.after}`}</span>
    </span>)}
  </p>;
}

export function HomeShowcase({ data, creators = null }: { data: Showcase | null; creators?: Creators | null }) {
  const now = new Date().toISOString();
  return <div id="jobs" className="mx-auto max-w-5xl px-4 py-8 md:py-12">
    <header className="mb-4 flex flex-col items-center text-center">
      <a href="/" className="mb-6 inline-flex items-center gap-2 text-[20px] font-bold text-warm-gray-600">
        {/* eslint-disable-next-line @next/next/no-img-element -- Static public asset; the Worker HTML has no image optimizer. */}
        <img src="/brand/icon.svg" alt="" width={22} height={22} />ugc.community
      </a>
      <h1 className="max-w-[900px] text-[clamp(2rem,4.4vw,2.75rem)] font-bold leading-[1.08] tracking-[-0.03em]">The database of paid UGC jobs</h1>
      {/* A/B test hero-stats-2026-12 (lib/experiments/experiment.ts): both arms are in the HTML, CSS shows one. */}
      <p data-exp-show="control" className="mt-4 max-w-[600px] text-[15px] leading-[1.6] text-warm-gray-600">Brands post paid video work for creators: pay per video, how many videos and the deadline, reviewed before it’s listed.</p>
      <HeroStats stats={data?.stats} />
      <div className="mt-8 flex w-full justify-center"><SearchBar big /></div>
      <p className="mt-4 flex flex-wrap justify-center gap-x-3 text-[13px] text-warm-gray-600">
        {/* One Browse link: it opens the filterable list for whichever view (jobs or creators) the table below shows. */}
        <a data-home-panel="jobs" href="/jobs" className="hover:text-warm-gray-900">Browse</a>
        <a data-home-panel="creators" href="/ugc-creators#creators" className="hover:text-warm-gray-900">Browse</a><span aria-hidden="true">·</span>
        <a href="/tutorials" className="hover:text-warm-gray-900">Tutorials</a><span aria-hidden="true">·</span>
        <a href="/advertise" className="hover:text-warm-gray-900">Advertise</a><span aria-hidden="true">·</span>
        <a id="public-account" href="/sign-in" className="hover:text-warm-gray-900">Log in</a>
      </p>
    </header>

    {data && !data.total ? <div className="mt-10 rounded-[14px] border border-field-line bg-surface"><EmptyBoard /></div> : !data ? <div role="alert" className="mt-10 rounded-[14px] border border-field-line bg-surface px-5 py-12 text-center"><h2 className="mb-1.5 text-[15px] font-bold">Jobs are temporarily unavailable</h2><p className="text-sm text-warm-gray-600">Please try again shortly.</p></div> : <>
      <div data-home-panel="jobs">
        <Row title="Recently posted" href="/jobs?sort=new" jobs={data.recent} now={now} start={1} />
        <Row title={data.highestIsWeek ? "Highest paying this week" : "Highest paying"} href="/jobs?sort=pay" jobs={data.highest} now={now} start={5} />
      </div>
      {creators && creators.total > 0 && <div data-home-panel="creators">
        <CreatorRow title="Recently updated" href="/ugc-creators?sort=recent#creators" creators={creators.recent} />
        <CreatorRow title="Most verified work" href="/ugc-creators#creators" creators={creators.creators} />
      </div>}
      {(data.feed.length > 0 || Boolean(creators?.total)) && <TopTable data={data} creators={creators} now={now} />}
      <p data-home-panel="jobs" className="mt-4 text-center text-[13px] text-warm-gray-600">Every job is reviewed by hand before it’s listed. Pay is what the brand states; never pay to apply.</p>
      <section className="mt-16 border-t border-field-line pt-8" aria-labelledby="categories-heading">
        <h2 id="categories-heading" className="mb-4 text-[16px] font-bold">Browse by category</h2>
        <ul className="flex flex-wrap gap-2 text-[13px]">{[...PLATFORM_TAGS, ...NICHES].map(tag => <li key={tag}><a href={tagPath(tag)} className="inline-flex h-8 items-center rounded-[8px] border border-field-line bg-surface px-3 text-warm-gray-700 hover:border-field-line-strong hover:text-warm-gray-900">{TAG_INFO[tag].label}</a></li>)}</ul>
      </section>
    </>}
    <div className="mt-8 [&_#faq]:px-0 [&_#faq]:pb-0"><FAQ /></div>
    <ShellFooter />
  </div>;
}
