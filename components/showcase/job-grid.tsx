import type { CSSProperties } from "react";
import type { BoardJob } from "@/lib/job-board/model";
import { brandSwatch, oneLiner, payFigure } from "@/lib/job-board/showcase-display";
import { isFeatured } from "@/lib/job-board/featured-terms";
import { isNew, postedAgo } from "@/lib/job-board/freshness";
import { TAG_INFO, isTag } from "@/lib/job-board/tags";
import { BrandTile } from "./home";

/**
 * /jobs as TrustMRR's marketplace (trustmrr.com/acquire, checked 2026-12-07): two columns of cards (logo, name,
 * category chip, two-line brief, a rule, three small stats). Featured cards carry their brand's tint.
 */
const PAY_SHORT: Record<string, string> = { cash: "Cash", mixed: "Base + bonus", performance_only: "Performance", affiliate: "Affiliate", gifted_or_unpaid: "Gifted" };

export function JobGrid({ jobs, offset }: { jobs: BoardJob[]; offset?: number }) {
  const now = new Date().toISOString();
  return <div className="@container">
    <ul aria-label="UGC jobs" className="grid grid-cols-1 gap-4 @xl:grid-cols-2">
      {jobs.map((job, index) => {
        const featured = isFeatured(job, now), pay = payFigure(job);
        const tag = (job.tags || "").split(",").find(isTag);
        const s = brandSwatch(job.company);
        const style = featured ? { "--tint": s.tint, "--tint-dark": s.tintDark, "--edge": s.edge, "--edge-dark": s.edgeDark } as CSSProperties : undefined;
        return <li key={job.id} data-analytics-job-id={job.id} data-analytics-position={offset === undefined ? undefined : offset + index + 1} data-featured={featured || undefined}>
          <a href={`/jobs/${job.id}`} style={style} className={`group relative flex h-full flex-col rounded-[12px] border transition-colors hover:border-warm-gray-400 ${featured ? "border-[var(--edge)] bg-[var(--tint)] dark:border-[var(--edge-dark)] dark:bg-[var(--tint-dark)]" : "border-field-line bg-surface"}`}>
            {(featured || isNew(job.published_at)) && <span className={`absolute right-0 top-0 rounded-bl-[8px] rounded-tr-[11px] px-2 py-1 text-[9px] font-bold tracking-[0.04em] ${featured ? "bg-[#FFE7A3] text-[#7A3412] dark:bg-[#3A2A0E] dark:text-[#F5B83D]" : "bg-[#DDF3E6] text-[#1F5A3D] dark:bg-[#12271C] dark:text-[#6BD19A]"}`}>{featured ? "FEATURED" : "NEW"}</span>}
            <span className="flex items-start gap-3 p-4 pb-0">
              <BrandTile company={job.company} logo={job.company_logo} size={48} />
              <span className="min-w-0 pr-14">
                <span role="heading" aria-level={2} className="block truncate text-[17px] font-bold group-hover:underline group-hover:underline-offset-4">{job.title}</span>
                <span className="mt-1 flex min-w-0 flex-wrap items-center gap-1.5 text-[12px]">
                  <span className="truncate text-warm-gray-600">{job.company}</span>
                  {tag && <span className="rounded-full border border-field-line px-2 py-0.5 text-[11px] text-warm-gray-700">{TAG_INFO[tag].label}</span>}
                </span>
              </span>
            </span>
            <span className="mx-4 mt-3 line-clamp-2 min-h-[40px] text-[13px] leading-5 text-warm-gray-600">{oneLiner(job)}</span>
            <span className="mt-4 grid grid-cols-3 gap-2 border-t border-dashed border-field-line p-4">
              {[["PER VIDEO", pay.numeric ? pay.value : "—"], ["PAY TYPE", PAY_SHORT[job.compensation_type] || "See brief"], ["POSTED", postedAgo(job.published_at) || "—"]].map(([term, value]) => <span key={term} className="min-w-0">
                <span className="block text-[10px] font-medium tracking-[0.04em] text-warm-gray-500">{term}</span>
                <span className="block truncate text-[15px] font-bold tabular-nums">{value}</span>
              </span>)}
            </span>
          </a>
        </li>;
      })}
    </ul>
  </div>;
}
