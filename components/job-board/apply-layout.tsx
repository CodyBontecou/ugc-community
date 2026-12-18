import type { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import type { BoardJob } from "@/lib/job-board/model";
import { compensationSummary } from "@/lib/job-board/presentation";
import { FormPage } from "@/components/showcase/page-shell";
import { applyCard, shortDate } from "./apply-panels";

/**
 * The frame of every apply step (write, review, check your email, confirm, sent): back link, the step on the left,
 * the job's summary on the right. Shared so the header and column don't move between those pages.
 */
export function ApplyLayout({ back, job, children }: { back: string; job: BoardJob | null; children: ReactNode }) {
  return <FormPage wide><main className="mx-auto max-w-[1200px] px-4 pt-2 sm:px-6">
    <a href={back} className="mb-4 inline-flex min-h-11 items-center gap-1.5 text-sm text-warm-gray-600 hover:text-warm-gray-900"><ArrowLeft size={16} aria-hidden="true" />{back === "/jobs" ? "Browse open jobs" : "Back to the job"}</a>
    <div className="flex flex-wrap items-start gap-6">
      <div className={`min-w-0 flex-[999_1_560px] ${job ? "" : "max-w-2xl"}`}>{children}</div>
      {job && <JobSummary job={job} />}
    </div>
  </main></FormPage>;
}

export function JobSummary({ job }: { job: BoardJob }) {
  const rows = [["Pay", compensationSummary(job.compensation_text, job.compensation_type), true], ["Deliverables", job.deliverables, false], ["Closes", job.closing_at ? shortDate(job.closing_at) : "", true]].filter(([, value]) => value) as [string, string, boolean][];
  return <aside className="flex max-w-[340px] flex-[1_1_280px] flex-col gap-3 max-sm:max-w-none">
    <div className={`${applyCard} px-5 py-[18px] [overflow-wrap:anywhere]`}>
      <p className="mb-0.5 text-[15px] font-semibold">{job.title}</p>
      <p className="mb-3 text-[13px] text-warm-gray-600">{job.company}</p>
      <dl className="flex flex-col gap-2.5">{rows.map(([term, value, numeric]) => <div key={term}><dt className="text-xs text-warm-gray-600">{term}</dt><dd className={`mt-0.5 line-clamp-3 text-sm ${numeric ? "tabular-nums" : ""}`}>{value}</dd></div>)}</dl>
    </div>
    <p className="px-1 text-[13px] text-warm-gray-600">The brand replies to you directly by email. We don’t share your email until you send.</p>
  </aside>;
}

