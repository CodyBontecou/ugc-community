import type { BoardJob } from "@/lib/job-board/model";
import { compensationSummary } from "@/lib/job-board/presentation";
import { isFeatured } from "@/lib/job-board/featured-terms";
import { PayType } from "./pay-type";
import { isHighlighted } from "@/lib/job-board/upgrade-terms";
import { isNew } from "@/lib/job-board/freshness";
import { SORT_LABELS, type Sort } from "@/lib/job-board/pay";
import { ArrowDown } from "lucide-react";
import { CompanyLogo } from "./company-logo";

/** The feed as one hairline table: brief and pay (with its type). Each row opens the full job page.
 *  The Pay header is a sort link; the feed's sort menu offers every order. */
/** In the main feed, `offset` is the number of listings on earlier pages, so `data-analytics-position` is the listing's rank in
 *  the whole feed. Other lists (a company's jobs) pass no offset and record no rank. */
/** `lockAfter` (signed-out /jobs) blurs the rows after it and makes them inert, under a free-account prompt. */
export function JobTable({ jobs, sort = "", sortUrl, offset, lockAfter, lockedTotal, signInHref = "/sign-in" }: { jobs: BoardJob[]; sort?: Sort; sortUrl?: (sort: Sort) => string; offset?: number; lockAfter?: number; lockedTotal?: number; signInHref?: string }) {
  const now = new Date().toISOString();
  const header = (label: string, value: Sort, className = "") => sortUrl
    ? <a href={sortUrl(sort === value ? "" : value)} aria-label={sort === value ? `Sorted by ${SORT_LABELS[value].toLowerCase()}. Sort by featured first` : `Sort by ${SORT_LABELS[value].toLowerCase()}`} className={`inline-flex items-center gap-1 hover:text-warm-gray-900 ${sort === value ? "font-medium text-warm-gray-900" : ""} ${className}`}>{label}<ArrowDown size={12} aria-hidden="true" className={sort === value ? "" : "opacity-0"} /></a>
    : <span className={className}>{label}</span>;
  return (
    <div className="relative">
      <div data-feed-nav className="hidden gap-6 border-b border-field-line bg-warm-white px-5 py-2.5 text-xs text-warm-gray-600 md:flex">
        <span className="flex-1">Brief</span><span className="w-[260px]">{header("Pay", "pay")}</span>
      </div>
      <ul aria-label={`UGC opportunities, ${SORT_LABELS[sort].toLowerCase()}`}>
        {jobs.map((job, index) => {
          const hidden = lockAfter !== undefined && index >= lockAfter;
          const featured = isFeatured(job, now), highlighted = !featured && isHighlighted(job, now), fresh = isNew(job.published_at);
          return (
            <li key={job.id} data-analytics-job-id={job.id} data-analytics-position={offset === undefined ? undefined : offset + index + 1} data-featured={featured || undefined} data-highlighted={highlighted || undefined} inert={hidden || undefined} aria-hidden={hidden || undefined} className={`border-b border-field-line ${hidden ? "pointer-events-none select-none blur-[5px]" : ""}`}>
              <a href={`/jobs/${job.id}`} className={`group flex flex-wrap items-start gap-x-6 gap-y-2 px-4 py-4 text-warm-gray-900 transition-colors hover:bg-warm-white sm:px-5 ${featured ? "bg-gradient-to-r from-butter/25 to-transparent dark:bg-none dark:bg-butter/20" : highlighted ? "bg-butter/20 shadow-[inset_3px_0_0_var(--color-sun)]" : ""}`}>
                <span className="flex min-w-0 flex-[1_1_320px] items-start gap-3">
                <CompanyLogo company={job.company} file={job.company_logo} size={32} className="mt-0.5" />
                <span className="min-w-0 flex-1">
                  <span role="heading" aria-level={2} className="mb-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[15px] font-medium tracking-[-0.01em] [overflow-wrap:anywhere]">
                    <span className="group-hover:underline group-hover:underline-offset-4">{job.title}</span>
                    {featured && <span className="sunset-badge inline-flex h-5 items-center rounded-full px-2 text-[11px] font-semibold">Featured</span>}
                    {fresh && !featured && <span className="inline-flex h-5 items-center gap-1 rounded-full border border-field-line px-2 text-[11px] font-medium text-warm-gray-700"><span aria-hidden="true" className="size-1.5 rounded-full bg-[#1F9D55]" />New</span>}
                  </span>
                  <span className="line-clamp-2 text-[13px] leading-5 text-warm-gray-600 [overflow-wrap:anywhere]"><span className="font-medium text-warm-gray-700">{job.company}</span>{job.deliverables ? ` · ${job.deliverables}` : ""}</span>
                </span>
                </span>
                <span className="flex min-w-0 flex-col items-start gap-1.5 md:w-[260px] max-md:w-full max-md:pl-11">
                  <span className="line-clamp-2 text-sm font-medium leading-5 [overflow-wrap:anywhere]">{compensationSummary(job.compensation_text, job.compensation_type)}</span>
                  <PayType type={job.compensation_type} size="sm" />
                </span>
              </a>
            </li>
          );
        })}
      </ul>
      {lockAfter !== undefined && jobs.length > lockAfter && <div className="absolute inset-x-0 bottom-0 flex items-start justify-center bg-gradient-to-b from-transparent via-surface/70 to-surface px-4 pb-10 pt-16" style={{ top: `${Math.min(100, (lockAfter / jobs.length) * 100)}%` }}>
        <div className="sticky top-24 w-full max-w-[400px] rounded-[16px] border border-field-line bg-surface p-6 text-center shadow-[0_20px_50px_rgba(26,22,20,0.15)]">
          <p className="mb-1.5 text-xl font-semibold tracking-[-0.02em]">See every open job</p>
          <p className="mb-5 text-sm text-warm-gray-600">{lockedTotal ? <><span className="tabular-nums">{lockedTotal}</span> reviewed jobs match. </> : null}Free, with a sign-in link by email.</p>
          <a href={signInHref} className="primary-action flex h-11 items-center justify-center rounded-[8px] text-[15px] font-semibold">Create free account</a>
          <a href={signInHref} className="mt-2 inline-flex min-h-10 items-center text-sm text-warm-gray-600 underline underline-offset-4 hover:text-warm-gray-900">I already have an account</a>
        </div>
      </div>}
    </div>
  );
}
