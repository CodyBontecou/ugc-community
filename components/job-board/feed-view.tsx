import Link from "@/components/public/link";
import { ArrowLeft, ArrowRight, ChevronDown, Search, X } from "lucide-react";
import type { boardFilterCounts, listBoardJobs, JobFilters } from "@/lib/job-board/search";
import { PAY_LABELS, PAY_TYPES } from "@/lib/job-board/display";
import { JobTable } from "./job-table";

// Rendered as static HTML by the public Worker: every control works as a plain link or form submit.
export function JobFeedView({ filters, result, counts, basePath = "/jobs" }: { filters: JobFilters; result: Awaited<ReturnType<typeof listBoardJobs>> | null; counts: Awaited<ReturnType<typeof boardFilterCounts>> | null; basePath?: "/" | "/jobs" }) {
  const activeFilters = [
    ...(filters.q ? [{ key: "q", label: `Search: ${filters.q}` }] : []),
    ...(filters.source ? [{ key: "source", label: filters.source === "direct" ? "Posted directly" : "External opportunities" }] : []),
    ...(filters.pay ? [{ key: "pay", label: PAY_LABELS[filters.pay] }] : []),
  ];
  const filterUrl = (remove?: string, page?: number) => {
    const query = new URLSearchParams();
    for (const key of ["q", "source", "pay"] as const) if (filters[key] && key !== remove) query.set(key, filters[key]);
    if (page && page > 1) query.set("page", String(page));
    return `${basePath}${query.size ? `?${query}` : ""}#jobs`;
  };
  const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-deep";
  const controlClass = `h-12 min-w-0 w-full rounded-2xl border-[1.5px] border-[#EFE2DB] bg-[#FFFCFB] px-4 text-base text-warm-gray-800 hover:border-peach-300 ${focusRing}`;
  const sources = [{ value: "", label: "All sources", short: "All" }, { value: "direct", label: "Posted directly", short: "Direct" }, { value: "external", label: "External", short: "External" }];
  const pages = result ? Math.ceil(result.total / result.pageSize) : 0;

  return (
    <section id="jobs" aria-label="Browse UGC opportunities" className="relative z-[1] scroll-mt-28 pb-16">
      <div className="container max-w-6xl max-sm:px-3">
        <div className="mb-4 flex items-center gap-2 overflow-x-auto pb-1 text-sm scrollbar-hide max-sm:-mx-3 max-sm:px-4" aria-label="Popular job filters">
          <span className="mr-1 shrink-0 text-[13px] text-warm-gray-600">Jump into</span>
          {[
            { label: "All jobs", count: counts?.total, show: true, query: "", active: !activeFilters.length },
            { label: "Guaranteed cash", count: counts?.cash, show: !counts || counts.cash > 0 || filters.pay === "cash", query: "?pay=cash", active: filters.pay === "cash" && !filters.q && !filters.source },
            { label: "Posted directly", count: counts?.direct, show: !counts || counts.direct > 0 || filters.source === "direct", query: "?source=direct", active: filters.source === "direct" && !filters.q && !filters.pay },
          ].filter(filter => filter.show).map(({ label, count, query, active }) => (
            <Link prefetch={false} key={label} href={`${basePath}${query}#jobs`} aria-current={active ? "page" : undefined} className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border px-4 text-sm font-medium ${focusRing} ${active ? "border-warm-gray-900 bg-warm-gray-900 text-white" : "border-peach-300/70 bg-white/85 text-warm-gray-700 hover:bg-peach-100"}`}>
              {label}{count !== undefined && <span className={`rounded-full px-2 py-px text-xs tabular-nums ${active ? "bg-white/20 text-white" : "bg-peach-100 text-clay"}`}>{count}</span>}
            </Link>
          ))}
        </div>

        <div className="overflow-hidden rounded-[28px] border border-peach-200 bg-white shadow-warm">
          <form key={JSON.stringify([filters.q, filters.source, filters.pay])} action={`${basePath}#jobs`} role="search" className="grid gap-2.5 bg-gradient-to-b from-[#FFFAF6] to-white p-3.5 sm:p-5 lg:grid-cols-[minmax(0,1fr)_auto_210px_auto] lg:items-center">
            <label className="min-w-0">
              <span className="sr-only">Search opportunities</span>
              <span className="relative block"><Search size={18} aria-hidden="true" className="pointer-events-none absolute left-4 top-[15px] text-clay" /><input type="search" enterKeyHint="search" name="q" defaultValue={filters.q} maxLength={100} placeholder="Search roles, brands, keywords…" className={`${controlClass} pl-11`} /></span>
            </label>
            <fieldset className="min-w-0">
              <legend className="sr-only">Source</legend>
              <div className="grid grid-cols-3 gap-0.5 rounded-2xl bg-[#F7EFEB] p-1">
                {sources.map(source => (
                  <label key={source.value} className="relative flex min-h-10 cursor-pointer items-center justify-center rounded-xl px-3 text-sm font-medium text-warm-gray-600 has-[:checked]:bg-white has-[:checked]:text-warm-gray-900 has-[:checked]:shadow-[0_2px_8px_rgba(26,22,20,0.08)] has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-rose-deep">
                    <input type="radio" name="source" value={source.value} defaultChecked={(filters.source || "") === source.value} className="sr-only" />
                    <span className="whitespace-nowrap"><span className="sm:hidden">{source.short}</span><span className="max-sm:hidden">{source.label}</span></span>
                  </label>
                ))}
              </div>
            </fieldset>
            <label className="relative min-w-0">
              <span className="sr-only">Compensation</span>
              <select name="pay" defaultValue={filters.pay} className={`${controlClass} appearance-none pr-10 forced-colors:appearance-auto`}>
                <option value="">All pay types</option>{PAY_TYPES.map(type => <option key={type} value={type}>{PAY_LABELS[type]}</option>)}
              </select>
              <ChevronDown size={16} aria-hidden="true" className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-warm-gray-600 forced-colors:hidden" />
            </label>
            <button className={`primary-action inline-flex h-12 items-center justify-center gap-2 rounded-2xl px-6 text-[15px] font-semibold ${focusRing}`}>Search jobs</button>
          </form>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-peach-100 px-4 py-3 text-[13px] text-warm-gray-600 sm:px-6">
            <p>{result ? <><span className="font-semibold tabular-nums text-warm-gray-900">{result.total}</span> {result.total === 1 ? "opportunity" : "opportunities"}{activeFilters.length > 0 ? " found" : " to explore"} · featured first, then newest</> : "UGC opportunities"}</p>
            {activeFilters.length > 0 && <div className="flex flex-wrap items-center gap-2">{activeFilters.map(filter => <Link prefetch={false} key={filter.key} href={filterUrl(filter.key)} aria-label={`Remove ${filter.label} filter`} className="inline-flex min-h-8 max-w-full items-center gap-1.5 rounded-full bg-peach-100 px-3 text-[13px] font-medium text-clay hover:bg-peach-200"><span className="truncate">{filter.label}</span><X size={12} aria-hidden="true" className="shrink-0" /></Link>)}<Link prefetch={false} href={`${basePath}#jobs`} className="inline-flex min-h-8 items-center px-1 font-semibold text-clay hover:underline">Clear all</Link></div>}
          </div>

          {!result ? <div role="alert" className="border-t border-peach-100 px-6 py-14 text-center"><h2 className="mb-3 text-3xl">Jobs are temporarily unavailable</h2><p className="text-sm text-warm-gray-600">Please try again shortly.</p></div> : !result.jobs.length ? <div className="border-t border-peach-100 px-6 py-14 text-center">
            <h2 className="mb-3 text-3xl">{activeFilters.length ? "No matching opportunities" : "New opportunities are on the way"}</h2>
            <p className="mx-auto mb-6 max-w-md text-sm text-warm-gray-600">{activeFilters.length ? "Try another keyword or clear your filters." : "We’re reviewing the first briefs. Hiring a UGC creator? Post your role for free."}</p>
            <Link prefetch={false} href={activeFilters.length ? `${basePath}#jobs` : "/post-job"} className="inline-flex min-h-11 items-center rounded-full border border-warm-gray-200 px-5 text-sm font-medium hover:bg-peach-100">{activeFilters.length ? "Clear filters" : "Post a free job"}</Link>
          </div> : <JobTable jobs={result.jobs} />}

          {result && result.total > result.pageSize && <nav aria-label="Job pagination" className="flex items-center justify-between gap-2 border-t border-peach-100 px-3 py-3 text-sm sm:px-6">
            {result.page > 1 ? <Link prefetch={false} href={filterUrl(undefined, result.page - 1)} className="inline-flex min-h-11 items-center gap-2 rounded-full border-[1.5px] border-[#EFE2DB] bg-white px-4 font-medium hover:bg-peach-100"><ArrowLeft size={15} aria-hidden="true" />Previous</Link> : <span className="inline-flex min-h-11 items-center gap-2 px-4 text-warm-gray-400"><ArrowLeft size={15} aria-hidden="true" />Previous</span>}
            <span className="tabular-nums text-warm-gray-600">Page {result.page} of {pages}</span>
            {result.page * result.pageSize < result.total ? <Link prefetch={false} href={filterUrl(undefined, result.page + 1)} className="inline-flex min-h-11 items-center gap-2 rounded-full border-[1.5px] border-[#EFE2DB] bg-white px-4 font-medium hover:bg-peach-100">Next<ArrowRight size={15} aria-hidden="true" /></Link> : <span className="inline-flex min-h-11 items-center gap-2 px-4 text-warm-gray-400">Next<ArrowRight size={15} aria-hidden="true" /></span>}
          </nav>}
        </div>
        {basePath === "/jobs" && <p className="mt-5 text-center text-sm"><Link prefetch={false} href="/apply-profile" className="font-medium text-rose-deep underline underline-offset-4">Create your quick-apply profile</Link></p>}
        <p className="mt-4 text-center text-xs text-warm-gray-600">Free to browse · Reviewed before publication · Quick apply by email where accepted</p>
      </div>
    </section>
  );
}
