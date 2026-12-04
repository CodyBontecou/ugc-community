import { ChevronDown, ExternalLink } from "lucide-react";
import { PAY_LABELS, safeLink } from "@/lib/job-board/display";
import type { BoardJob } from "@/lib/job-board/model";
import { compensationSummary } from "@/lib/job-board/presentation";
import { JobCard } from "./job-card";
import { isFeatured } from "@/lib/job-board/featured-terms";

function postedDate(job: BoardJob) {
  const value = job.source_kind === "external" ? job.source_published_at : job.published_at;
  if (!value || Number.isNaN(Date.parse(value))) return null;
  return { value, label: new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(value)) };
}

// Warm tile colours for the company initial, picked from the company name so a brand keeps its colour.
const TILES = ["bg-butter text-amber-deep", "bg-peach-300/70 text-clay", "bg-rose-soft text-rose-deep"];
function tile(company: string) {
  let hash = 0;
  for (const char of company) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return TILES[hash % TILES.length];
}

export function SourceBadge({ kind }: { kind: BoardJob["source_kind"] }) {
  return <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${kind === "direct" ? "bg-rose-soft text-rose-deep" : "bg-butter-soft text-amber-deep"}`}>{kind === "direct" ? "Posted directly" : "External opportunity"}</span>;
}

export function JobTable({ jobs }: { jobs: BoardJob[] }) {
  const now = new Date().toISOString();
  const columns = "lg:grid lg:grid-cols-[minmax(0,2.2fr)_minmax(0,1.3fr)_minmax(0,1fr)_72px_200px] lg:items-center lg:gap-5";

  return (
    <div>
      <div aria-hidden="true" className={`hidden border-y border-peach-100 bg-[#FFFAF7] px-6 py-2.5 text-xs font-medium text-warm-gray-600 ${columns}`}>
        <span>Role / company</span><span>Compensation</span><span>Source</span><span>Posted</span><span className="text-right">Apply</span>
      </div>
      <ul aria-label="UGC opportunities, featured first, then newest" className="divide-y divide-peach-100 max-lg:border-t max-lg:border-peach-100">
        {jobs.map(job => {
          const date = postedDate(job);
          const applicationUrl = safeLink(job.application_url);
          const featured = isFeatured(job, now);
          return (
            <li key={job.id} className={`relative ${featured ? "bg-gradient-to-r from-butter/30 to-peach-300/20" : ""}`} data-analytics-job-id={job.id} data-featured={featured || undefined}>
              <details name="job-briefs" className="group peer">
                <summary className={`block cursor-pointer list-none p-4 hover:bg-[#FFF8F5]/80 group-open:bg-[#FFF8F5]/80 sm:px-6 sm:py-5 [&::-webkit-details-marker]:hidden ${columns}`}>
                  <span className="flex min-w-0 items-start gap-3 pr-12 lg:items-center lg:pr-0">
                    <span aria-hidden="true" className={`flex size-11 shrink-0 items-center justify-center rounded-[14px] text-base font-bold ${tile(job.company)}`}>{job.company.trim().charAt(0).toUpperCase() || "·"}</span>
                    <span className="block min-w-0">
                      {featured && <span className="sunset-badge mb-1 inline-block rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide">Featured</span>}
                      <span role="heading" aria-level={2} className="block break-words text-base font-semibold leading-snug text-warm-gray-900">{job.title}</span>
                      <span className="mt-0.5 block break-words text-sm text-warm-gray-600">{job.company}</span>
                    </span>
                  </span>
                  <span className="mt-3 block min-w-0 pl-14 lg:mt-0 lg:pl-0">
                    <span className="line-clamp-2 break-words font-[family-name:var(--font-display)] text-2xl leading-tight text-warm-gray-900">{compensationSummary(job.compensation_text, job.compensation_type)}</span>
                    <span className="mt-0.5 block text-xs text-warm-gray-600">{PAY_LABELS[job.compensation_type]}</span>
                  </span>
                  <span className="mt-2.5 flex flex-wrap items-center gap-2.5 pl-14 pr-36 lg:mt-0 lg:block lg:pl-0 lg:pr-0">
                    <SourceBadge kind={job.source_kind} />
                    {date && <time dateTime={date.value} className="text-xs text-warm-gray-600 lg:hidden">Posted {date.label}</time>}
                  </span>
                  <span className="hidden text-[13px] text-warm-gray-600 lg:block">
                    {date ? <time dateTime={date.value} title={`${date.value.slice(0, 10)} (UTC)`}>{date.label}</time> : "Not stated"}
                  </span>
                  <span className="absolute right-4 top-4 lg:static lg:flex lg:justify-start">
                    <span className="inline-flex size-10 items-center justify-center rounded-xl border-[1.5px] border-[#EFE2DB] bg-white text-warm-gray-700 lg:size-auto lg:min-h-10 lg:gap-1.5 lg:border-0 lg:bg-transparent lg:px-0 lg:text-[13px] lg:font-medium lg:text-warm-gray-600">
                      <span className="sr-only lg:not-sr-only"><span className="group-open:hidden">Brief</span><span className="hidden group-open:inline">Hide</span></span><ChevronDown size={16} aria-hidden="true" className="transition-transform group-open:rotate-180" />
                    </span>
                  </span>
                </summary>
                <div className="px-3 pb-4 sm:px-6 sm:pb-6"><JobCard job={job} /></div>
              </details>
              <div className="absolute bottom-4 right-4 sm:right-6 lg:bottom-auto lg:top-1/2 lg:-translate-y-1/2 peer-open:hidden">
                {job.email_apply_enabled ? (
                  <a href={`/jobs/${job.id}/apply`} aria-label={`Quick apply by email for ${job.title} at ${job.company}`} className="primary-action inline-flex min-h-11 items-center justify-center whitespace-nowrap rounded-full px-4 text-sm font-semibold">Quick apply</a>
                ) : applicationUrl && (
                  <a href={applicationUrl} target="_blank" rel="noopener noreferrer nofollow" aria-label={`Apply for ${job.title} at ${job.company} (opens in a new tab)`} className="primary-action inline-flex min-h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-4 text-sm font-semibold">Apply<ExternalLink size={14} aria-hidden="true" /></a>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
