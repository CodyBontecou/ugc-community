import { ExternalLink, CalendarDays } from "lucide-react";
import { PAY_LABELS, safeLink } from "@/lib/job-board/display";
import type { BoardJob } from "@/lib/job-board/model";

export function JobCard({ job }: { job: BoardJob }) {
  const sourceUrl = job.source_url && safeLink(job.source_url);
  return <article className="rounded-3xl border border-peach-200 bg-white p-5 sm:p-7">
    <p className="mb-5 max-w-3xl whitespace-pre-line break-words leading-relaxed text-warm-gray-700">{job.description}</p>
    <div className="mb-6 rounded-2xl bg-peach-100/70 px-4 py-3.5">
      <p className="text-xs font-semibold uppercase tracking-wider text-clay">{PAY_LABELS[job.compensation_type]}</p>
      <p className="mt-1 break-words font-medium text-warm-gray-900">{job.compensation_text || "Compensation not stated in the source"}</p>
    </div>
    <dl className="mb-6 grid gap-5 text-sm sm:grid-cols-3">{[["Deliverables", job.deliverables, "bg-coral-dark"], ["Usage rights", job.usage_rights, "bg-sun"], ["Eligibility", job.eligibility, "bg-rose"]].map(([label, value, dot]) => <div key={label}><dt className="mb-1.5 flex items-center gap-2 font-semibold text-warm-gray-900"><span aria-hidden="true" className={`size-2 rounded-full ${dot}`} />{label}</dt><dd className="whitespace-pre-line break-words leading-relaxed text-warm-gray-600">{value || "Not stated in the source"}</dd></div>)}</dl>
    <div className="flex flex-col gap-4 border-t border-dashed border-peach-300/70 pt-5 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-warm-gray-600">
        <span className="inline-flex items-center gap-1.5"><CalendarDays size={14} aria-hidden="true" />{job.closing_at ? `Closes ${job.closing_at.slice(0, 10)} (UTC)` : "Closing date not stated"}</span>
        <span>{job.source_kind === "external" ? `Originally posted ${job.source_published_at?.slice(0, 10) || "Unknown"}` : `Posted ${job.published_at?.slice(0, 10)}`}</span>
        <span>{job.source_kind === "direct" ? "Terms provided by the brand, employer not independently verified" : `Reviewed ${job.verified_at?.slice(0, 10)}`}</span>
      </div>
      <div className="flex flex-wrap items-center gap-4">
        {job.email_apply_enabled ? <a href={`/jobs/${job.id}/apply`} className="primary-action inline-flex min-h-11 items-center gap-2 rounded-full px-6 font-semibold">Quick apply by email</a> : safeLink(job.application_url) && <a href={safeLink(job.application_url)!} target="_blank" rel="noopener noreferrer nofollow" className="primary-action inline-flex min-h-11 items-center gap-2 rounded-full px-6 font-semibold">Apply at original destination<ExternalLink size={15} aria-hidden="true" /></a>}
        {sourceUrl && <a href={sourceUrl} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-clay underline-offset-4 hover:underline">View original source<ExternalLink size={13} aria-hidden="true" /></a>}
      </div>
    </div>
  </article>;
}
