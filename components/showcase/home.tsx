import type { CSSProperties } from "react";
import { BadgeCheck } from "lucide-react";
import type { ShowcaseJob, homeShowcase } from "@/lib/job-board/showcase";
import { brandSwatch, oneLiner, payFigure, totalLabel, videosLabel } from "@/lib/job-board/showcase-display";
import { FEATURED_DAYS, isFeatured } from "@/lib/job-board/featured-terms";
import { isNew, postedAgo } from "@/lib/job-board/freshness";
import { isTag, NICHES, PLATFORM_TAGS, TAG_INFO, tagPath, type Tag } from "@/lib/job-board/tags";
import { EmptyBoard } from "@/components/job-board/feed-view";
import { CompanyLogo } from "@/components/job-board/company-logo";
import { FAQ } from "@/components/landing/faq";
import { CreatorAvatar } from "@/components/job-board/creator-identity";
import { nicheList } from "@/components/job-board/creator-display";
import { CreatorSocials } from "@/components/job-board/creator-socials";
import { EmailSignup } from "@/components/email/email-signup";
import { SORTS, SORT_LABELS, type Sort } from "@/lib/job-board/pay";
import { accentVars } from "@/lib/job-board/profile-brand-shared";
import type { homeCreators } from "@/lib/public-site/creators";
import { openJobs } from "@/lib/public-site/list-lock";
import { ListLock } from "./list-lock";
import { ShellFooter } from "./shell-footer";

/**
 * The feed-first homepage (owner decision 2026-12-09, canvas "ugc.community — feed-first redesign", full-width
 * variant, after RemoteOK): no hero and no rails. Visitors land on the feed: Featured listings pinned on top, every
 * other open job below, newest first, in full-width rows. The asks come once they're on it: the Monday-jobs sign-up
 * inside the list, the brand band after it. HomeBar is the header's second row (components/showcase/shell.tsx).
 * Plain markup for the public Worker.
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

/** Short platform and niche labels for a row's pills: "TikTok", "Reels", "Beauty". At most three. */
const SHORT_TAG: Partial<Record<Tag, string>> = { instagram: "Reels", youtube: "Shorts" };
const rowTags = (job: { tags?: string | null }) => (job.tags || "").split(",").map(tag => tag.trim()).filter(isTag).filter(tag => tag !== "worldwide").slice(0, 3).map(tag => SHORT_TAG[tag] || TAG_INFO[tag].label.replace(/ &.*$/, ""));

/** The badge before a title: FEATURED (pinned, paid) or NEW (published in the last two days). */
function Badge({ featured, fresh }: { featured: boolean; fresh: boolean }) {
  if (featured) return <span className="shrink-0 rounded-[4px] bg-[#FFE7A3] px-1.5 py-0.5 text-[9px] font-bold tracking-[0.04em] text-[#7A3412] dark:bg-[#3A2A0E] dark:text-[#F5B83D]">FEATURED</span>;
  if (fresh) return <span className="shrink-0 rounded-[4px] bg-[#DDF3E6] px-1.5 py-0.5 text-[9px] font-bold tracking-[0.04em] text-[#1F5A3D] dark:bg-[#12271C] dark:text-[#6BD19A]">NEW</span>;
  return null;
}

/**
 * Columns of a feed row. Phones: logo, the job (badge and age above the title, company and brief under it), pay.
 * From a 768px-wide feed: logo, job (company and brief), platform pills, pay, posted, Apply.
 */
const COLS = "grid grid-cols-[40px_minmax(0,1fr)_auto] items-center gap-3 @3xl:grid-cols-[44px_minmax(0,2fr)_minmax(0,1.1fr)_112px_72px_84px] @3xl:gap-5";
const PAD = "px-4 sm:px-8";

/** One job: the whole row is its link. Featured rows are pinned at the top on a butter band, like RemoteOK's. */
function FeedRow({ job, now, position, featured }: { job: ShowcaseJob; now: string; position: number; featured: boolean }) {
  const pay = payFigure(job), fresh = isNew(job.published_at), ago = postedAgo(job.published_at), tags = rowTags(job);
  return <li data-analytics-job-id={job.id} data-analytics-position={position} data-featured={featured || undefined}
    className={featured ? "border-b border-[#F0C96A] bg-butter-soft dark:border-[#3D2F10]" : "border-b border-field-line"}>
    <a href={`/jobs/${job.id}`} className={`group ${COLS} ${PAD} py-3.5 transition-colors ${featured ? "hover:bg-[#FFE9B8] dark:hover:bg-[#33280F]" : "hover:bg-surface"}`}>
      <BrandTile company={job.company} logo={job.company_logo} size={40} />
      <span className="min-w-0">
        <span className="mb-0.5 flex items-center gap-1.5 @3xl:hidden"><Badge featured={featured} fresh={fresh} />{ago && <span className="text-[11px] text-warm-gray-600">{ago}</span>}</span>
        <span className="flex min-w-0 items-center gap-2">
          <span className="line-clamp-2 text-[14px] font-bold leading-[1.3] group-hover:underline group-hover:underline-offset-4 @3xl:line-clamp-1 @3xl:text-[15px]">{job.title}</span>
          <span className="hidden @3xl:contents"><Badge featured={featured} fresh={fresh} /></span>
        </span>
        {/* Phones: company and the brief, two lines, then the platform/niche pills (shipped from feed-mobile-brief-2026-12). */}
        <span className="@3xl:hidden">
          <span className="mt-0.5 line-clamp-2 text-[12px] text-warm-gray-600">{job.company} · {oneLiner(job)}</span>
          {tags.length > 0 && <span className="mt-1.5 flex flex-wrap gap-1.5">{tags.map(tag => <span key={tag} className={`rounded-full border px-2 py-0.5 text-[11px] text-warm-gray-700 ${featured ? "border-[#E8C877] dark:border-[#4A3A15]" : "border-field-line"}`}>{tag}</span>)}</span>}
        </span>
        <span className="mt-0.5 hidden truncate text-[12px] text-warm-gray-600 @3xl:block">{job.company} · {oneLiner(job)}</span>
      </span>
      <span className="hidden flex-wrap gap-1.5 @3xl:flex">{tags.map(tag => <span key={tag} className={`rounded-full border px-2 py-0.5 text-[11px] text-warm-gray-700 ${featured ? "border-[#E8C877] dark:border-[#4A3A15]" : "border-field-line"}`}>{tag}</span>)}</span>
      <span className="max-w-[96px] text-right leading-[1.1] @3xl:max-w-none">
        <span className={pay.numeric ? "text-[16px] font-bold tabular-nums @3xl:text-[17px]" : "text-[12px] text-warm-gray-600"}>{pay.value}</span>
        {pay.numeric && <span className="block text-[10px] text-warm-gray-600 @3xl:inline @3xl:text-[11px]"><span className="@3xl:hidden">per video</span><span className="hidden @3xl:inline">/video</span></span>}
        {/* Phones, variant arm only (feed-mobile-apply-chip-2026-12): the desktop Apply chip, inside the row link. */}
        <span data-exp-show="variant" aria-hidden="true" className={`mt-2 ml-auto flex h-7 w-fit items-center justify-center rounded-[8px] px-3 text-[12px] font-bold @3xl:hidden ${featured ? "bg-ink text-on-ink" : "border border-field-line-strong bg-surface font-medium"}`}>Apply</span>
      </span>
      <span className="hidden text-right text-[12px] text-warm-gray-600 @3xl:block">{ago}</span>
      <span aria-hidden="true" className={`hidden h-9 items-center justify-center justify-self-end rounded-[8px] px-3.5 text-[12px] font-bold @3xl:inline-flex ${featured ? "bg-ink text-on-ink" : "border border-field-line-strong bg-surface font-medium"}`}>Apply</span>
    </a>
  </li>;
}

/** A homepage link that keeps the platform filter and the sort. */
const homeHref = (platform: string, sort: Sort | "" = "") => {
  const query = new URLSearchParams();
  if (platform) query.set("platform", platform);
  if (sort) query.set("sort", sort);
  return query.size ? `/?${query}` : "/";
};

/** After this many unpinned jobs, the feed pauses for the Monday-jobs sign-up. */
const SIGNUP_AFTER = 6;

/**
 * Every open job, full width: Featured (paid) listings pinned on top, then newest first. The Monday-jobs sign-up sits
 * in the list after a few jobs; the brand band follows it. The platform pills above swap the list (?platform=), and the
 * sort links re-order it (?sort=, the same sorts as /jobs; Featured stays pinned in every sort). `locked` (signed
 * out): the list stops after the first few unpinned jobs, with a free-account box (lib/public-site/list-lock.ts).
 */
function JobsFeed({ data, now, locked }: { data: Showcase; now: string; locked: boolean }) {
  const sort = data.options.sort || "";
  const pinned = data.feed.filter(job => isFeatured(job, now)).length;
  const shown = locked ? openJobs(data.feed, now) : data.feed.slice(0, 100);
  const head = shown.slice(0, pinned + SIGNUP_AFTER), rest = shown.slice(pinned + SIGNUP_AFTER);
  const row = (job: ShowcaseJob, i: number) => <FeedRow key={job.id} job={job} now={now} position={i + 1} featured={i < pinned} />;
  const platform = data.options.platform ? TAG_INFO[data.options.platform as Tag]?.label : "";
  return <div data-home-panel="jobs">
    <div className={`${PAD} flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-field-line py-3`}>
      <h1 className="text-[14px] font-bold">{platform ? `Paid ${platform} UGC jobs` : "Paid UGC jobs"}</h1>
      <p className="text-[12px] text-warm-gray-600">{data.total} open · every job reviewed before it’s listed · never pay to apply</p>
      <nav aria-label="Sort jobs" className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-[12px] sm:ml-auto">
        <span className="text-warm-gray-500">Sort:</span>
        {SORTS.map(value => <a key={value} href={homeHref(data.options.platform, value)} aria-current={sort === value ? "true" : undefined}
          className={sort === value ? "font-bold text-warm-gray-900" : "text-warm-gray-600 underline-offset-4 hover:text-warm-gray-900 hover:underline"}>{SORT_LABELS[value]}</a>)}
      </nav>
    </div>
    <div className="@container">
      <div aria-hidden="true" className={`${COLS} ${PAD} hidden border-b border-field-line py-2.5 text-[11px] font-medium tracking-[0.04em] text-warm-gray-500 @3xl:grid`}>
        <span /><span>JOB</span><span>PLATFORMS &amp; NICHE</span><span className="text-right">PAY</span><span className="text-right">POSTED</span><span />
      </div>
      {shown.length ? <ol aria-label={`UGC jobs: Featured first, then ${SORT_LABELS[sort].toLowerCase()}`}>
        {head.map(row)}
        <li className="border-b border-field-line bg-peach-100 dark:bg-surface"><EmailSignup source="feed" variant="strip" instance="home" copy={{ title: "Get new jobs before they fill up", body: "One email on Mondays with every new paid job. Or create a free creator profile and apply in one tap." }} /></li>
        {rest.map((job, i) => row(job, i + head.length))}
      </ol> : <p className={`${PAD} py-12 text-center text-[13px] text-warm-gray-600`}>No open {platform} jobs right now. <a href={homeHref("", sort)} className="font-medium text-warm-gray-900 underline underline-offset-4">Show every platform</a></p>}
      {locked ? data.feed.length > shown.length && <div className={`${PAD} border-b border-field-line py-8`}><ListLock total={data.feed.length} noun="jobs" returnTo="/" /></div>
        : data.total > shown.length && <a href={sort ? `/jobs?sort=${sort}` : "/jobs"} className="flex min-h-13 items-center justify-center border-b border-field-line px-4 py-2 text-center text-[14px] font-medium hover:bg-surface">Show all {data.total} jobs →</a>}
    </div>
    <BrandBand />
  </div>;
}

/** The ask for brands, once they've seen the feed: posting is free, Featured pins it on top. */
function BrandBand() {
  return <section aria-labelledby="brands-heading" className={`${PAD} flex flex-wrap items-center justify-between gap-x-12 gap-y-4 bg-ink py-8 text-on-ink`}>
    <div className="min-w-0 flex-[1_1_360px]">
      <p className="text-[11px] font-bold tracking-[0.04em] opacity-70">FOR BRANDS</p>
      <h2 id="brands-heading" className="mt-1.5 text-[20px] font-bold text-on-ink">Hiring UGC creators?</h2>
      <p className="mt-1 max-w-[520px] text-[13px] leading-[1.55] opacity-80">Posting is free and every job is reviewed before it’s listed. Feature yours to pin it at the very top of this feed for {FEATURED_DAYS} days.</p>
    </div>
    <div className="flex flex-wrap gap-2">
      <a href="/post-job" className="inline-flex h-11 items-center rounded-[8px] bg-on-ink px-5 text-[14px] font-bold text-ink hover:opacity-90">Post a job</a>
      <a href="/advertise" className="inline-flex h-11 items-center rounded-[8px] border border-on-ink/30 px-5 text-[14px] font-medium hover:border-on-ink">Feature a job</a>
    </div>
  </section>;
}

/**
 * The Creators view: the same full-width rows, in the directory's default order (most verified jobs first): who they
 * are, what they make, where, and links to their TikTok, Instagram and YouTube. `locked` (signed out): only the newest few.
 */
function CreatorsFeed({ data, locked }: { data: Creators | null; locked: boolean }) {
  const note = `${PAD} border-b border-field-line py-12 text-center text-[13px] text-warm-gray-600`;
  const join = <a href="/apply-profile" className="font-medium text-warm-gray-900 underline underline-offset-4">Create your free profile</a>;
  const cols = "grid grid-cols-[44px_minmax(0,1fr)_96px] items-center gap-3 @3xl:grid-cols-[44px_minmax(0,2fr)_minmax(0,1fr)_96px] @3xl:gap-5";
  return <div data-home-panel="creators">
    <div className={`${PAD} flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-field-line py-3`}>
      <h2 className="text-[14px] font-bold">UGC creators</h2>
      <p className="text-[12px] text-warm-gray-600">Creators brands can hire · {locked ? "recently updated first" : "most verified work first"} · <a href="/ugc-creators#creators" className="underline underline-offset-4 hover:text-warm-gray-900">search and filter</a></p>
    </div>
    {!data ? <p role="alert" className={note}>Creators are temporarily unavailable. <a href="/ugc-creators" className="font-medium text-warm-gray-900 underline underline-offset-4">Open the creator directory</a>.</p>
      : !data.total ? <p className={note}>No creators are listed yet. Are you a creator? {join}.</p>
      : <ol aria-label={`UGC creators: ${locked ? "recently updated" : "most verified jobs"} first`} className="@container">
        {data.creators.map(({ profile, slug, brand, verified }) => {
          const niche = nicheList(profile.niches)[0];
          // The row is a grid, not one big link: the name's link stretches over it, the social logos sit above.
          return <li key={slug} style={accentVars(brand.accent)} className={`group relative ${cols} ${PAD} border-b border-field-line py-3.5 hover:bg-surface`}>
            <CreatorAvatar name={profile.name} brand={brand} seed={profile.name} className="size-11 text-[13px]" />
            <span className="min-w-0">
              <span className="flex min-w-0 items-center gap-2">
                <a href={`/ugc-creators/${slug}`} className="truncate text-[14px] font-bold after:absolute after:inset-0 group-hover:underline group-hover:underline-offset-4">{profile.name}</a>
                {verified > 0 && <span className="inline-flex shrink-0 items-center gap-0.5 text-[11px] font-medium text-[#0F5C2E] dark:text-[#8FE0B5]"><BadgeCheck size={13} aria-hidden="true" />{verified} verified</span>}
              </span>
              <span className="block truncate text-[12px] text-warm-gray-600"><span className="capitalize @3xl:hidden">{[niche, profile.location].filter(Boolean).join(" · ") || profile.headline}</span><span className="hidden @3xl:inline">{profile.headline}</span></span>
            </span>
            <span className="hidden min-w-0 flex-col @3xl:flex"><span className="truncate text-[14px] capitalize">{niche || "—"}</span>{profile.location && <span className="truncate text-[12px] text-warm-gray-600">{profile.location}</span>}</span>
            <CreatorSocials profile={profile} className="justify-end text-right" />
          </li>;
        })}
      </ol>}
    {locked && data && data.total > data.creators.length && <div className={`${PAD} border-b border-field-line py-8`}><ListLock total={data.total} noun="creators" returnTo="/" /></div>}
    <section aria-labelledby="creator-join-heading" className={`${PAD} flex flex-wrap items-center justify-between gap-x-12 gap-y-4 border-b border-field-line bg-peach-100 py-7 dark:bg-surface`}>
      <div className="min-w-0 flex-[1_1_360px]">
        <h2 id="creator-join-heading" className="text-[20px] font-bold">Are you a creator?</h2>
        <p className="mt-1 text-[13px] leading-[1.55] text-warm-gray-600">Make a free profile, show your best videos, and choose whether brands can find you here.</p>
      </div>
      <a href="/apply-profile" className="primary-action inline-flex h-11 items-center rounded-[8px] px-5 text-[14px] font-bold">Create your free profile</a>
    </section>
  </div>;
}

/**
 * Jobs or creators: tabs in the header's second row. lib/home-view.ts remembers the choice and sets data-home-view on
 * <html> before paint; app/globals.css shows the matching panel and marks the matching tab. The script also sets
 * aria-pressed before React hydrates, hence suppressHydrationWarning (Next pages; the Worker page is never hydrated).
 * Without the script the tabs stay hidden and the Jobs view shows.
 */
function ViewToggle({ jobs, creators }: { jobs?: number; creators?: number }) {
  const count = (n?: number) => n === undefined ? null : <span className="home-view-count text-[11px] tabular-nums">{n}</span>;
  const button = "home-view-choice inline-flex h-11 shrink-0 items-center gap-1.5 text-[14px] font-medium transition-colors";
  return <div role="group" aria-label="Show jobs or creators" className="home-view-toggle shrink-0 items-center gap-5">
    <button type="button" data-home-view-choice="jobs" suppressHydrationWarning className={button}>Jobs{count(jobs)}</button>
    <button type="button" data-home-view-choice="creators" suppressHydrationWarning className={button}>Creators{count(creators)}</button>
  </div>;
}

/** The homepage's header row: Jobs / Creators, then (Jobs view) the platform filter and niche shortcuts. */
export function HomeBar({ data, creators = null }: { data: Showcase | null; creators?: Creators | null }) {
  const platform = data?.options.platform || "", sort = data?.options.sort || "";
  const pill = "inline-flex h-8 shrink-0 items-center rounded-full border px-3 text-[12px] whitespace-nowrap";
  const off = `${pill} border-field-line bg-surface text-warm-gray-700 hover:border-field-line-strong hover:text-warm-gray-900`;
  const on = `${pill} border-ink bg-ink font-bold text-on-ink`;
  return <div className="flex items-center gap-4 border-t border-field-line/60 pl-4 sm:gap-6 sm:pl-8">
    <ViewToggle jobs={data?.total} creators={creators?.total} />
    <nav data-home-panel="jobs" aria-label="Filter jobs" className="-my-px flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto py-2 pr-4 scrollbar-hide sm:pr-8">
      <span aria-hidden="true" className="mr-1 h-5 w-px shrink-0 bg-field-line" />
      <a href={homeHref("", sort)} aria-current={!platform ? "true" : undefined} className={!platform ? on : off}>All</a>
      {PLATFORM_TAGS.map(tag => <a key={tag} href={homeHref(tag, sort)} aria-current={platform === tag ? "true" : undefined} className={platform === tag ? on : off}>{SHORT_TAG[tag] || TAG_INFO[tag].label}</a>)}
      {NICHES.map(tag => <a key={tag} href={tagPath(tag)} className={off}>{TAG_INFO[tag].label}</a>)}
    </nav>
  </div>;
}

/** The homepage body under the header: the feed (or the creators), the FAQ and the footer. Plain markup for the Worker. */
export function HomeShowcase({ data, creators = null, locked = false }: { data: Showcase | null; creators?: Creators | null; locked?: boolean }) {
  const now = new Date().toISOString();
  return <div id="jobs">
    {data && !data.total ? <div data-home-panel="jobs" className="border-b border-field-line"><EmptyBoard /></div>
      : !data ? <div data-home-panel="jobs" role="alert" className={`${PAD} border-b border-field-line py-12 text-center`}><h1 className="mb-1.5 text-[15px] font-bold">Jobs are temporarily unavailable</h1><p className="text-sm text-warm-gray-600">Please try again shortly.</p></div>
      : <JobsFeed data={data} now={now} locked={locked} />}
    <CreatorsFeed data={creators} locked={locked} />
    <div className="mx-auto max-w-5xl px-4">
      <div className="mt-12 [&_#faq]:px-0 [&_#faq]:pb-0"><FAQ /></div>
      <ShellFooter />
    </div>
  </div>;
}
