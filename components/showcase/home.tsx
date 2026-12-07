import { Plus, Search } from "lucide-react";
import type { ShowcaseJob, homeShowcase } from "@/lib/job-board/showcase";
import { brandInitial, brandSwatch, oneLiner, payFigure, totalLabel, videosLabel } from "@/lib/job-board/showcase-display";
import { isFeatured } from "@/lib/job-board/featured-terms";
import { isNew, postedAgo } from "@/lib/job-board/freshness";
import { PLATFORM_TAGS, TAG_INFO, tagPath } from "@/lib/job-board/tags";
import { EmptyBoard } from "@/components/job-board/feed-view";

/**
 * The v3 homepage body (redesign canvas v3 "Home", after TrustMRR's front page): a centered headline and search,
 * two rows of job cards, then every open job ranked by pay. Plain markup: the public Worker renders it statically.
 */
type Showcase = Awaited<ReturnType<typeof homeShowcase>>;

export function BrandTile({ company, size = 40 }: { company: string; size?: number }) {
  return <span aria-hidden="true" className="grid shrink-0 place-items-center rounded-[10px] font-bold text-white" style={{ width: size, height: size, fontSize: size * 0.42, background: brandSwatch(company).solid }}>{brandInitial(company)}</span>;
}

function Badge({ job, now }: { job: ShowcaseJob; now: string }) {
  if (isFeatured(job, now)) return <span className="sunset-badge rounded-full px-2 py-0.5 text-[11px] font-semibold text-[#1A1614]">Featured</span>;
  if (isNew(job.published_at)) return <span className="rounded-full bg-[#DDF3E6] px-2 py-0.5 text-[11px] font-semibold text-[#1F5A3D] dark:bg-[#12271C] dark:text-[#8FD3AC]">New</span>;
  if (job.compensation_type === "cash") return <span className="rounded-full bg-[#FFF1CC] px-2 py-0.5 text-[11px] font-semibold text-[#7A4B00] dark:bg-[#2A2010] dark:text-[#F2C46B]">Cash</span>;
  return null;
}

function JobCard({ job, now, position }: { job: ShowcaseJob; now: string; position?: number }) {
  const pay = payFigure(job);
  return <li data-analytics-job-id={job.id} data-analytics-position={position} data-featured={isFeatured(job, now) || undefined} className="min-w-[250px] flex-1 snap-start max-sm:min-w-[78%]">
    <a href={`/jobs/${job.id}`} className="group flex h-full flex-col gap-3 rounded-[14px] border border-field-line bg-surface p-4 transition-colors hover:border-field-line-strong">
      <span className="flex items-start gap-3">
        <BrandTile company={job.company} />
        <span className="min-w-0 flex-1">
          <span className="line-clamp-1 text-[15px] font-semibold tracking-[-0.01em] group-hover:underline group-hover:underline-offset-4">{job.title}</span>
          <span className="line-clamp-1 text-[13px] text-warm-gray-600">{job.company}</span>
        </span>
        <Badge job={job} now={now} />
      </span>
      <span className="line-clamp-2 min-h-10 text-[13px] leading-5 text-warm-gray-600">{oneLiner(job)}</span>
      <span className="mt-auto grid grid-cols-3 gap-2 border-t border-field-line pt-3">
        {[["Per video", pay.numeric ? pay.value : "—"], ["Videos", videosLabel(job)], ["Total", totalLabel(job)]].map(([term, value]) => <span key={term} className="min-w-0">
          <span className="block font-mono text-[10px] uppercase tracking-[0.08em] text-warm-gray-500">{term}</span>
          <span className="block truncate font-mono text-[15px] font-semibold tabular-nums">{value}</span>
        </span>)}
      </span>
    </a>
  </li>;
}

function Row({ title, note, href, jobs, now, start }: { title: string; note: string; href: string; jobs: ShowcaseJob[]; now: string; start: number }) {
  if (!jobs.length) return null;
  return <section className="mt-8 first:mt-0" aria-label={title}>
    <div className="mb-3 flex items-end justify-between gap-4">
      <div><h2 className="text-lg tracking-[-0.02em]">{title}</h2><p className="text-sm text-warm-gray-600">{note}</p></div>
      <a href={href} className="inline-flex min-h-11 items-center text-sm font-medium text-warm-gray-900">View all <span aria-hidden="true" className="ml-1">→</span></a>
    </div>
    <ul className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-1 scrollbar-hide @xl:mx-0 @xl:grid @xl:grid-cols-2 @xl:overflow-visible @xl:px-0 @4xl:grid-cols-4">
      {jobs.slice(0, 4).map((job, i) => <JobCard key={job.id} job={job} now={now} position={start + i} />)}
    </ul>
  </section>;
}

const MEDALS = ["linear-gradient(135deg,#FFE08A,#F5B83D)", "linear-gradient(135deg,#ECECEC,#BDBDBD)", "linear-gradient(135deg,#F2C29B,#C98450)"];

/** The feed as TrustMRR's ranked table: rank, job, brand, videos, pay. Edge to edge in the center column. */
export function TopPayTable({ jobs, now, start = 9 }: { jobs: ShowcaseJob[]; now: string; start?: number }) {
  const cols = "grid grid-cols-[28px_minmax(0,1fr)_auto] items-center gap-3 sm:gap-4 md:grid-cols-[36px_minmax(0,1.6fr)_minmax(0,0.8fr)_90px_120px]";
  return <div data-email-modal-trigger="">
    <div aria-hidden="true" className={`${cols} sticky top-14 z-[2] border-b border-field-line bg-surface/95 px-3 py-3 text-[13px] font-medium text-warm-gray-600 backdrop-blur-sm sm:px-5 md:top-16`}>
      <span className="text-center">#</span><span>Job</span><span className="hidden md:block">Brand</span><span className="hidden text-right md:block">Videos</span><span className="text-right">Pay per video</span>
    </div>
    <ol aria-label="Open jobs ranked by pay per video">
      {jobs.map((job, i) => {
        const pay = payFigure(job), posted = postedAgo(job.published_at), medal = i < 3 && pay.numeric;
        return <li key={job.id} data-analytics-job-id={job.id} data-analytics-position={start + i} data-featured={isFeatured(job, now) || undefined} className="border-b border-field-line">
          <a href={`/jobs/${job.id}`} className={`group ${cols} px-3 py-3 hover:bg-warm-white sm:px-5`}>
            <span className="grid justify-items-center">
              <span className="grid size-7 place-items-center rounded-full font-mono text-[13px] font-semibold text-[#1A1614]" style={medal ? { background: MEDALS[i] } : undefined}>
                <span className={medal ? "" : "text-warm-gray-600"}>{i + 1}</span>
              </span>
            </span>
            <span className="flex min-w-0 items-center gap-3">
              <BrandTile company={job.company} size={40} />
              <span className="min-w-0">
                <span className="flex min-w-0 items-center gap-2"><span className="truncate text-[15px] font-semibold tracking-[-0.01em] group-hover:underline group-hover:underline-offset-4">{job.title}</span><Badge job={job} now={now} /></span>
                <span className="block truncate text-[13px] text-warm-gray-600"><span className="md:hidden">{job.company} · </span>{oneLiner(job)}</span>
              </span>
            </span>
            <span className="hidden min-w-0 md:block">
              <span className="block truncate text-sm font-medium">{job.company}</span>
              {posted && <span className="block text-xs text-warm-gray-500">Posted {posted}</span>}
            </span>
            <span className="hidden text-right font-mono text-sm tabular-nums text-warm-gray-700 md:block">{videosLabel(job)}</span>
            <span className="text-right">
              <span className={`block font-mono font-semibold tabular-nums tracking-[-0.02em] ${pay.numeric ? "text-lg sm:text-xl" : "text-[13px] text-warm-gray-700"}`}>{pay.value}</span>
            </span>
          </a>
        </li>;
      })}
    </ol>
  </div>;
}

export function HomeShowcase({ data }: { data: Showcase | null }) {
  const now = new Date().toISOString();
  return <section id="jobs" className="relative z-[1] scroll-mt-20 pb-10">
    <div className="flex flex-col items-center px-4 pb-8 pt-10 text-center sm:px-8 sm:pt-12">
      <h1 className="max-w-[760px] text-[clamp(2rem,4.6vw,3.25rem)] leading-[1.04] tracking-[-0.045em]">The database of <span className="gradient-text">paid UGC jobs</span></h1>
      <p className="mt-3 max-w-[560px] text-[15px] text-warm-gray-600 sm:text-base">Every job is reviewed, with pay per video, videos and deadline up front.{data?.total ? <> <span className="font-medium tabular-nums text-warm-gray-900">{data.total}</span> open now.</> : null}</p>
      <div className="mt-6 flex w-full max-w-[620px] flex-col gap-2 sm:flex-row">
        <form action="/jobs" role="search" className="relative flex-1">
          <label><span className="sr-only">Search jobs</span>
            <Search size={18} aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-warm-gray-500" />
            <input type="search" name="q" maxLength={100} enterKeyHint="search" autoComplete="off" placeholder="Search brands, niches, platforms…" className="h-11 w-full rounded-[10px] border border-field-line bg-surface pl-10 pr-3 text-base text-warm-gray-900 placeholder:text-warm-gray-500 hover:border-field-line-strong" />
          </label>
          <button type="submit" className="sr-only">Search</button>
        </form>
        <a href="/post-job" className="primary-action inline-flex h-11 items-center justify-center gap-1.5 rounded-[10px] px-5 text-[15px] font-semibold"><Plus size={16} aria-hidden="true" />Post a job</a>
      </div>
      <p className="mt-2 flex flex-wrap justify-center gap-x-4 text-[13px] text-warm-gray-600">
        {PLATFORM_TAGS.map(tag => <a key={tag} href={tagPath(tag)} className="inline-flex min-h-8 items-center hover:text-warm-gray-900">{TAG_INFO[tag].label} jobs</a>)}
        <a href="/advertise" className="inline-flex min-h-8 items-center hover:text-warm-gray-900">Feature your job</a>
      </p>
    </div>

    {data && !data.total ? <div className="border-t border-field-line"><EmptyBoard /></div> : !data ? <div role="alert" className="border-t border-field-line px-5 py-12 text-center"><h2 className="mb-1.5 text-[15px] font-medium tracking-normal">Jobs are temporarily unavailable</h2><p className="text-sm text-warm-gray-600">Please try again shortly.</p></div> : <>
      <div className="px-4 sm:px-5">
        <Row title="Recently posted" note="The newest reviewed jobs." href="/jobs?sort=new#jobs" jobs={data.recent} now={now} start={1} />
        <Row title={data.highestIsWeek ? "Highest paying this week" : "Highest paying"} note="Guaranteed pay per video, highest first." href="/jobs?sort=pay#jobs" jobs={data.highest} now={now} start={5} />
      </div>
      {data.topPay.length > 0 && <section className="mt-10 border-t border-field-line" aria-labelledby="top-pay-heading">
        <div className="flex items-end justify-between gap-4 px-4 pb-3 pt-6 sm:px-5">
          <div><h2 id="top-pay-heading" className="text-[22px] tracking-[-0.03em]">All open jobs</h2><p className="text-sm text-warm-gray-600">Ranked by guaranteed pay per video.</p></div>
          <a href="/jobs#jobs" className="inline-flex min-h-11 items-center text-sm font-medium text-warm-gray-900">Search and filter <span aria-hidden="true" className="ml-1">→</span></a>
        </div>
        <TopPayTable jobs={data.topPay} now={now} />
      </section>}
    </>}
  </section>;
}
