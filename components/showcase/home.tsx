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
  return <section className="mt-12" aria-label={title}>
    <div className="mb-4 flex items-end justify-between gap-4">
      <div><h2 className="text-[22px] tracking-[-0.03em]">{title}</h2><p className="text-sm text-warm-gray-600">{note}</p></div>
      <a href={href} className="inline-flex min-h-11 items-center text-sm font-medium text-warm-gray-900">View all <span aria-hidden="true" className="ml-1">→</span></a>
    </div>
    <ul className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-1 scrollbar-hide sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 lg:grid-cols-4">
      {jobs.slice(0, 4).map((job, i) => <JobCard key={job.id} job={job} now={now} position={start + i} />)}
    </ul>
  </section>;
}

const MEDALS = ["linear-gradient(135deg,#FFE08A,#F5B83D)", "linear-gradient(135deg,#ECECEC,#BDBDBD)", "linear-gradient(135deg,#F2C29B,#C98450)"];

export function TopPayTable({ jobs, now, start = 9 }: { jobs: ShowcaseJob[]; now: string; start?: number }) {
  return <ol data-email-modal-trigger="" aria-label="Top paying jobs" className="overflow-hidden rounded-[14px] border border-field-line bg-surface">
    {jobs.map((job, i) => {
      const pay = payFigure(job), posted = postedAgo(job.published_at);
      return <li key={job.id} data-analytics-job-id={job.id} data-analytics-position={start + i} data-featured={isFeatured(job, now) || undefined} className="border-b border-field-line last:border-b-0">
        <a href={`/jobs/${job.id}`} className="group flex items-center gap-3 px-3 py-3.5 hover:bg-warm-white sm:gap-4 sm:px-5">
          <span className="grid size-7 shrink-0 place-items-center rounded-full font-mono text-[13px] font-semibold text-[#1A1614]" style={i < 3 ? { background: MEDALS[i] } : undefined}>
            <span className={i < 3 ? "" : "text-warm-gray-500"}>{i + 1}</span>
          </span>
          <BrandTile company={job.company} size={36} />
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-2"><span className="truncate text-[15px] font-semibold tracking-[-0.01em] group-hover:underline group-hover:underline-offset-4">{job.title}</span><Badge job={job} now={now} /></span>
            <span className="line-clamp-1 text-[13px] text-warm-gray-600">{job.company} · {oneLiner(job)}</span>
          </span>
          <span className="hidden w-[110px] shrink-0 text-right text-[13px] text-warm-gray-600 md:block">{videosLabel(job) !== "—" ? `${videosLabel(job)} videos` : posted ? `Posted ${posted}` : ""}</span>
          <span className="w-[96px] shrink-0 text-right sm:w-[120px]">
            <span className={`block font-mono font-semibold tabular-nums tracking-[-0.02em] ${pay.numeric ? "text-[20px] sm:text-[22px]" : "text-[14px]"}`}>{pay.value}</span>
            {pay.unit && <span className="block text-[11px] text-warm-gray-500">{pay.unit}</span>}
          </span>
        </a>
      </li>;
    })}
  </ol>;
}

export function HomeShowcase({ data }: { data: Showcase | null }) {
  const now = new Date().toISOString();
  return <section id="jobs" className="relative z-[1] mx-auto max-w-[1100px] scroll-mt-20 px-4 pb-16 pt-10 sm:px-6 sm:pt-16">
    <div className="flex flex-col items-center text-center">
      <span aria-hidden="true" className="mb-5 grid size-12 place-items-center rounded-[14px] sunset-fill text-lg font-bold text-[#1A1614]">U</span>
      <h1 className="max-w-[760px] text-[clamp(2.25rem,6vw,3.75rem)] leading-[1.02] tracking-[-0.045em]">The database of <span className="gradient-text">paid UGC jobs</span></h1>
      <p className="mt-4 max-w-[560px] text-base text-warm-gray-600 sm:text-lg">Every job is reviewed, with pay per video, videos and deadline up front.{data?.total ? <> <span className="font-medium tabular-nums text-warm-gray-900">{data.total}</span> open now.</> : null}</p>
      <div className="mt-7 flex w-full max-w-[620px] flex-col gap-2 sm:flex-row">
        <form action="/jobs" role="search" className="relative flex-1">
          <label><span className="sr-only">Search jobs</span>
            <Search size={18} aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-warm-gray-500" />
            <input type="search" name="q" maxLength={100} enterKeyHint="search" autoComplete="off" placeholder="Search brands, niches, platforms…" className="h-12 w-full rounded-[10px] border border-field-line bg-surface pl-10 pr-3 text-base text-warm-gray-900 placeholder:text-warm-gray-500 hover:border-field-line-strong" />
          </label>
          <button type="submit" className="sr-only">Search</button>
        </form>
        <a href="/post-job" className="primary-action inline-flex h-12 items-center justify-center gap-1.5 rounded-[10px] px-5 text-[15px] font-semibold"><Plus size={16} aria-hidden="true" />Post a job</a>
      </div>
      <p className="mt-3 flex flex-wrap justify-center gap-x-4 gap-y-1 text-[13px] text-warm-gray-600">
        {PLATFORM_TAGS.map(tag => <a key={tag} href={tagPath(tag)} className="inline-flex min-h-8 items-center hover:text-warm-gray-900">{TAG_INFO[tag].label} jobs</a>)}
        <a href="/advertise" className="inline-flex min-h-8 items-center hover:text-warm-gray-900">Feature your job</a>
      </p>
    </div>

    {data && !data.total ? <div className="mt-12 rounded-[14px] border border-field-line bg-surface"><EmptyBoard /></div> : !data ? <div role="alert" className="mt-12 rounded-[14px] border border-field-line bg-surface px-5 py-12 text-center"><h2 className="mb-1.5 text-[15px] font-medium tracking-normal">Jobs are temporarily unavailable</h2><p className="text-sm text-warm-gray-600">Please try again shortly.</p></div> : <>
      <Row title="Recently posted" note="The newest reviewed jobs." href="/jobs?sort=new#jobs" jobs={data.recent} now={now} start={1} />
      <Row title={data.highestIsWeek ? "Highest paying this week" : "Highest paying"} note="Guaranteed pay per video, highest first." href="/jobs?sort=pay#jobs" jobs={data.highest} now={now} start={5} />
      {data.topPay.length > 0 && <section className="mt-12" aria-labelledby="top-pay-heading">
        <div className="mb-4 flex items-end justify-between gap-4">
          <div><h2 id="top-pay-heading" className="text-[22px] tracking-[-0.03em]">Top paying jobs</h2><p className="text-sm text-warm-gray-600">Open jobs ranked by guaranteed pay per video.</p></div>
          <a href="/jobs?sort=pay#jobs" className="inline-flex min-h-11 items-center text-sm font-medium text-warm-gray-900">All {data.total} jobs <span aria-hidden="true" className="ml-1">→</span></a>
        </div>
        <TopPayTable jobs={data.topPay} now={now} />
      </section>}
    </>}
  </section>;
}
