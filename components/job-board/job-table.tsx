import type { BoardJob } from "@/lib/job-board/model";
import { compensationSummary } from "@/lib/job-board/presentation";
import { isFeatured } from "@/lib/job-board/featured-terms";
import { PayType, shortDate } from "./pay-type";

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
          const featured = isFeatured(job, now), closes = shortDate(job.closing_at);
          return (
            <li key={job.id} data-analytics-job-id={job.id} data-featured={featured || undefined} className="border-b border-field-line">
              <a href={`/jobs/${job.id}`} className={`flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-4 text-warm-gray-900 transition-colors hover:bg-warm-white sm:px-5 ${featured ? "bg-gradient-to-r from-butter/25 to-transparent" : ""}`}>
                <span className="min-w-0 flex-[1_1_320px]">
                  <span role="heading" aria-level={2} className="mb-1 flex flex-wrap items-center gap-2 text-[15px] font-medium tracking-[-0.01em] [overflow-wrap:anywhere]">
                    {featured && <span className="sunset-badge rounded-full px-2 py-px text-[11px] font-semibold uppercase tracking-[0.04em]">Featured</span>}
                    {job.title}
                  </span>
                  <span className="line-clamp-2 text-[13px] text-warm-gray-600 [overflow-wrap:anywhere]">{job.company}{job.deliverables ? ` · ${job.deliverables}` : ""}</span>
                </span>
                <span className="w-full font-mono text-sm font-medium md:w-[190px] max-md:order-3 max-md:w-auto max-md:flex-1">{compensationSummary(job.compensation_text, job.compensation_type)}</span>
                <span className="md:w-[170px] max-md:order-4"><PayType type={job.compensation_type} /></span>
                <span className="font-mono text-[13px] text-warm-gray-600 md:w-24 md:text-right max-md:order-2 max-md:w-full">{closes ? <><span className="md:sr-only">Closes </span><time dateTime={job.closing_at!}>{closes}</time></> : <span className="max-md:hidden">Open</span>}</span>
              </a>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
