import { ExternalLink, CalendarDays } from "lucide-react";
import { APPLY_LINK_REL, PAY_LABELS, applyOptions } from "@/lib/job-board/display";
import type { BoardJob } from "@/lib/job-board/model";
import { companyPath } from "@/lib/job-board/company-path";
import { JobTags, SaveJobButton } from "./job-meta";

export function JobCard({ job }: { job: BoardJob }) {
  const { quick, site } = applyOptions(job);
  return <article className="rounded-3xl border border-peach-200 bg-surface p-5 sm:p-7">
    <JobTags job={job} className="mb-4" />
    <p className="mb-5 max-w-3xl whitespace-pre-line break-words leading-relaxed text-warm-gray-700">{job.description}</p>
    <div className="mb-6 rounded-2xl bg-peach-100/70 px-4 py-3.5">
      <p className="text-xs font-semibold uppercase tracking-wider text-clay">{PAY_LABELS[job.compensation_type]}</p>
      <p className="mt-1 break-words font-medium text-warm-gray-900">{job.compensation_text || "Compensation not stated"}</p>
    </div>
    <dl className="mb-6 grid gap-5 text-sm sm:grid-cols-3">{[["Deliverables", job.deliverables, "bg-coral-dark"], ["Usage rights", job.usage_rights, "bg-sun"], ["Eligibility", job.eligibility, "bg-rose"]].map(([label, value, dot]) => <div key={label}><dt className="mb-1.5 flex items-center gap-2 font-semibold text-warm-gray-900"><span aria-hidden="true" className={`size-2 rounded-full ${dot}`} />{label}</dt><dd className="whitespace-pre-line break-words leading-relaxed text-warm-gray-600">{value || "Not stated"}</dd></div>)}</dl>
    <div className="flex flex-col gap-4 border-t border-dashed border-peach-300/70 pt-5 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 flex-1 flex-wrap gap-x-5 gap-y-1.5 text-xs text-warm-gray-600">
        <span className="inline-flex items-center gap-1.5"><CalendarDays size={14} aria-hidden="true" />{job.closing_at ? `Closes ${job.closing_at.slice(0, 10)} (UTC)` : "Closing date not stated"}</span>
        <span>Posted {job.published_at?.slice(0, 10)}</span>
        <a href={`/jobs/${job.id}`} className="font-medium text-warm-gray-800 underline underline-offset-4">Full job page</a>
        {job.company_slug && <a href={companyPath(job.company_slug)} className="font-medium text-warm-gray-800 underline underline-offset-4">More from {job.company}</a>}
        <span>Terms provided by the brand, employer not independently verified</span>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-3">
        <SaveJobButton jobId={job.id} />
        {/* One primary action: quick apply when the listing takes it, with the brand's own page as a secondary link. */}
        {quick && site && <a href={site} target="_blank" rel={APPLY_LINK_REL} className="inline-flex min-h-11 items-center gap-2 whitespace-nowrap rounded-full border border-field-line bg-surface px-5 font-medium text-warm-gray-900 hover:bg-peach-100">Brand’s site<ExternalLink size={15} aria-hidden="true" /></a>}
        {quick ? <a href={`/jobs/${job.id}/apply`} className="primary-action inline-flex min-h-11 items-center gap-2 whitespace-nowrap rounded-full px-6 font-semibold">Quick apply by email</a> : site && <a href={site} target="_blank" rel={APPLY_LINK_REL} className="primary-action inline-flex min-h-11 items-center gap-2 whitespace-nowrap rounded-full px-6 font-semibold">Apply on the brand’s site<ExternalLink size={15} aria-hidden="true" /></a>}
      </div>
    </div>
  </article>;
}
