import type { BoardJob } from "@/lib/job-board/model";
import { compensationSummary } from "@/lib/job-board/presentation";
import { isFeatured } from "@/lib/job-board/featured-terms";
import { PayType, shortDate } from "./pay-type";
import { isHighlighted } from "@/lib/job-board/upgrade-terms";
import { isNew } from "@/lib/job-board/freshness";

/** The feed as one hairline table: brief, pay, type, closing date. Each row opens the full job page. */
export function JobTable({ jobs }: { jobs: BoardJob[] }) {
  const now = new Date().toISOString();
  return (
    <div>
      <div aria-hidden="true" className="hidden gap-4 border-b border-field-line bg-warm-white px-5 py-2.5 text-xs text-warm-gray-600 md:flex">
        <span className="flex-1">Brief</span><span className="w-[190px]">Pay</span><span className="w-[170px]">Type</span><span className="w-24 text-right">Closes</span>
      </div>
      <ul aria-label="UGC opportunities, featured first, then newest">
        {jobs.map(job => {
          const featured = isFeatured(job, now), highlighted = !featured && isHighlighted(job, now), fresh = isNew(job.published_at), closes = shortDate(job.closing_at);
          return (
            <li key={job.id} data-analytics-job-id={job.id} data-featured={featured || undefined} data-highlighted={highlighted || undefined} className="border-b border-field-line">
              <a href={`/jobs/${job.id}`} className={`flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-4 text-warm-gray-900 transition-colors hover:bg-warm-white sm:px-5 ${featured ? "bg-gradient-to-r from-butter/25 to-transparent" : highlighted ? "bg-butter/20 shadow-[inset_3px_0_0_var(--color-sun)]" : ""}`}>
                <span className="min-w-0 flex-[1_1_320px]">
                  <span role="heading" aria-level={2} className="mb-1 flex flex-wrap items-center gap-2 text-[15px] font-medium tracking-[-0.01em] [overflow-wrap:anywhere]">
                    {featured && <span className="sunset-badge rounded-full px-2 py-px text-[11px] font-semibold uppercase tracking-[0.04em]">Featured</span>}
                    {fresh && !featured && <span className="rounded-full bg-peach-100 px-2 py-px text-[11px] font-semibold uppercase tracking-[0.04em] text-[#7A3412] dark:text-peach-line">New</span>}
                    {job.title}
                  </span>
                  <span className="line-clamp-2 text-[13px] text-warm-gray-600 [overflow-wrap:anywhere]">{job.company}{job.deliverables ? ` · ${job.deliverables}` : ""}</span>
                </span>
                <span className="w-full text-sm font-medium tabular-nums md:w-[190px] md:font-mono max-md:order-3 max-md:line-clamp-2 max-md:w-auto max-md:flex-1">{compensationSummary(job.compensation_text, job.compensation_type)}</span>
                <span className="md:w-[170px] max-md:order-4"><PayType type={job.compensation_type} /></span>
                <span className="font-mono text-[13px] text-warm-gray-600 md:w-24 md:text-right max-md:order-2 max-md:w-full">{closes ? <><span className="md:sr-only">Closes </span>{closes}</> : <span className="max-md:hidden">Open</span>}</span>
              </a>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
