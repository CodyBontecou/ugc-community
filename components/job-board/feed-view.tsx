import Link from "@/components/public/link";
import { ArrowLeft, ArrowRight, Search, X } from "lucide-react";
import type { boardFilterCounts, listBoardJobs, JobFilters } from "@/lib/job-board/search";
import { PAY_LABELS, PAY_TYPES } from "@/lib/job-board/display";
import { JobTable } from "./job-table";
import { EmailSignup } from "@/components/email/email-signup";

// Rendered as static HTML by the public Worker: every control works as a plain link or form submit.
export function JobFeedView({ filters, result, counts, basePath = "/jobs" }: { filters: JobFilters; result: Awaited<ReturnType<typeof listBoardJobs>> | null; counts: Awaited<ReturnType<typeof boardFilterCounts>> | null; basePath?: "/" | "/jobs" }) {
  const activeFilters = [
    ...(filters.q ? [{ key: "q", label: `Search: ${filters.q}` }] : []),
    ...(filters.pay ? [{ key: "pay", label: PAY_LABELS[filters.pay] }] : []),
  ];
  const url = (next: { q?: string; pay?: string; page?: number }) => {
    const query = new URLSearchParams();
    if (next.q) query.set("q", next.q);
    if (next.pay) query.set("pay", next.pay);
    if (next.page && next.page > 1) query.set("page", String(next.page));
    return `${basePath}${query.size ? `?${query}` : ""}#jobs`;
  };
  const filterUrl = (remove?: string, page?: number) => url({ q: remove === "q" ? undefined : filters.q, pay: remove === "pay" ? undefined : filters.pay, page });
  const pages = result ? Math.ceil(result.total / result.pageSize) : 0;
  const pill = "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-[13px]";
  const pageLink = "inline-flex h-8 items-center gap-1.5 rounded-[6px] border border-field-line bg-surface px-3 text-[13px] text-warm-gray-900 hover:bg-peach-100";

  return (
    <section id="jobs" aria-label="Browse UGC opportunities" className="relative z-[1] scroll-mt-20">
      <div className="mx-auto max-w-[1200px] px-4 pb-6 pt-10 sm:px-6 sm:pt-14">
        {basePath === "/" && <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="mb-1.5 text-[32px]">Open jobs</h2>
            <p className="text-[15px] text-warm-gray-600">The details up front, the full brief one click away.</p>
          </div>
          <Link prefetch={false} href="/post-job" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-warm-gray-900">Post a free job <span aria-hidden="true">→</span></Link>
        </div>}

        <div className="mb-4 flex flex-wrap items-center gap-3">
          <form key={JSON.stringify([filters.q, filters.pay])} action={`${basePath}#jobs`} role="search" className="relative min-w-0 flex-[1_1_280px] sm:max-w-[360px]">
            <label><span className="sr-only">Search jobs</span>
              <Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-3 text-warm-gray-500" />
              <input type="search" enterKeyHint="search" name="q" defaultValue={filters.q} maxLength={100} autoComplete="off" placeholder="Search briefs, brands, platforms…" className="h-10 w-full rounded-[6px] border border-field-line bg-surface pl-9 pr-3 text-sm text-warm-gray-900 placeholder:text-warm-gray-500 hover:border-field-line-strong max-sm:h-11 max-sm:text-base" />
            </label>
            {filters.pay && <input type="hidden" name="pay" value={filters.pay} />}
            <button type="submit" className="sr-only">Search jobs</button>
          </form>
          <nav aria-label="Compensation" className="-mx-4 flex gap-1.5 overflow-x-auto px-4 scrollbar-hide max-sm:[mask-image:linear-gradient(to_right,#000_85%,transparent)] sm:mx-0 sm:flex-wrap sm:px-0">
            {[{ value: "", label: "All jobs", count: counts?.total }, ...PAY_TYPES.filter(type => type !== "unspecified").map(type => ({ value: type as string, label: PAY_LABELS[type], count: type === "cash" ? counts?.cash : undefined }))].map(({ value, label, count }) => {
              const active = (filters.pay || "") === value;
              return <Link prefetch={false} key={label} href={url({ q: filters.q, pay: value })} aria-current={active ? "page" : undefined} className={`${pill} ${active ? "sunset-badge border-peach-line font-semibold" : "border-field-line bg-surface text-warm-gray-900 hover:bg-peach-100"}`}>{label}{count !== undefined && <span className="font-mono text-xs opacity-70">{count}</span>}</Link>;
            })}
          </nav>
        </div>

        {activeFilters.length > 0 && <div className="mb-3 flex flex-wrap items-center gap-2 text-[13px] text-warm-gray-600">
          <span>{result ? <><span className="font-mono font-medium text-warm-gray-900">{result.total}</span> {result.total === 1 ? "job" : "jobs"} found</> : "Filters"}</span>
          {activeFilters.map(filter => <Link prefetch={false} key={filter.key} href={filterUrl(filter.key)} aria-label={`Remove ${filter.label} filter`} className="inline-flex h-7 max-w-full items-center gap-1.5 rounded-full border border-field-line bg-surface px-2.5 hover:bg-peach-100"><span className="truncate">{filter.label}</span><X size={12} aria-hidden="true" className="shrink-0" /></Link>)}
          <Link prefetch={false} href={`${basePath}#jobs`} className="inline-flex min-h-7 items-center px-1 font-medium text-warm-gray-900 underline underline-offset-4">Clear all</Link>
        </div>}

        <div className="overflow-hidden rounded-[12px] border border-field-line bg-surface">
          {!result ? <div role="alert" className="px-5 py-12 text-center"><h2 className="mb-1.5 text-[15px] font-medium tracking-normal">Jobs are temporarily unavailable</h2><p className="text-sm text-warm-gray-600">Please try again shortly.</p></div> : !result.jobs.length ? activeFilters.length ? <div className="px-5 py-12 text-center">
            <h2 className="mb-1.5 text-[15px] font-medium tracking-normal">No jobs match these filters</h2>
            <p className="mb-4 text-sm text-warm-gray-600">Try another pay type, or clear the search. New briefs arrive every week.</p>
            <div className="flex flex-wrap justify-center gap-2">
              <Link prefetch={false} href={`${basePath}#jobs`} className="inline-flex h-10 items-center rounded-[6px] border border-field-line bg-surface px-3.5 text-sm hover:bg-peach-100">Clear All</Link>
              <a href="#alerts" className="inline-flex h-10 items-center rounded-[6px] bg-ink px-3.5 text-sm font-medium text-on-ink hover:bg-ink-hover">Email Me New Jobs</a>
            </div>
          </div> : <EmptyBoard /> : <JobTable jobs={result.jobs} />}

          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-[13px] text-warm-gray-600 sm:px-5">
            <span>Free to browse · Reviewed before publication · Quick apply by email where accepted</span>
            {result && result.total > result.pageSize && <nav aria-label="Job pagination" className="flex items-center gap-2">
              {result.page > 1 ? <Link prefetch={false} href={filterUrl(undefined, result.page - 1)} className={pageLink}><ArrowLeft size={14} aria-hidden="true" />Previous</Link> : <span className="inline-flex h-8 items-center gap-1.5 px-3 text-warm-gray-400"><ArrowLeft size={14} aria-hidden="true" />Previous</span>}
              <span className="font-mono text-xs">{result.page} / {pages}</span>
              {result.page * result.pageSize < result.total ? <Link prefetch={false} href={filterUrl(undefined, result.page + 1)} className={pageLink}>Next<ArrowRight size={14} aria-hidden="true" /></Link> : <span className="inline-flex h-8 items-center gap-1.5 px-3 text-warm-gray-400">Next<ArrowRight size={14} aria-hidden="true" /></span>}
            </nav>}
          </div>
        </div>
        <EmailSignup id="alerts" source="feed" />
        {basePath === "/jobs" && <p className="mt-5 text-center text-sm"><Link prefetch={false} href="/apply-profile" className="font-medium text-warm-gray-900 underline underline-offset-4">Create your quick-apply profile</Link></p>}
      </div>
    </section>
  );
}

export const EMPTY_BOARD_STEPS = [
  { title: "Brands post their roles", body: "Brands post UGC briefs directly on ugc.community. Each one is reviewed for clear pay terms and a way to apply before it is published." },
  { title: "Compare pay before you apply", body: "Listings show whether a role pays cash, product, performance bonuses, or a mix, along with the deliverables and usage rights." },
  { title: "Apply with one profile", body: "Create a quick-apply profile once and send it to any brand that accepts applications by email." },
];

export const EMPTY_BOARD_GUIDES = [
  { href: "/tutorials/find-paid-ugc-jobs", label: "Where to find paid UGC jobs" },
  { href: "/tutorials/apply-for-ugc-jobs", label: "How to apply for UGC jobs as a beginner" },
  { href: "/tutorials/compare-ugc-compensation", label: "How to compare UGC pay and deliverables" },
  { href: "/tutorials/ugc-job-brief-template", label: "UGC job brief template for brands" },
];

// Shown while the board has no published jobs, so the listing explains how it
// works and points to guides instead of rendering an empty page (a soft 404).
function EmptyBoard() {
  return (
    <div className="px-5 py-12 sm:px-10">
      <div className="text-center">
        <h2 className="mb-2 text-2xl">New opportunities are on the way</h2>
        <p className="mx-auto mb-8 max-w-xl text-sm text-warm-gray-600">We’re reviewing the first briefs. Here’s how the board works and how to get ready before they go live.</p>
      </div>
      <h3 className="sr-only">How the job board works</h3>
      <ol className="mx-auto mb-8 grid max-w-4xl gap-4 text-left sm:grid-cols-3">
        {EMPTY_BOARD_STEPS.map((step, index) => (
          <li key={step.title} className="rounded-[8px] border border-field-line p-4">
            <p className="mb-1 font-mono text-xs text-warm-gray-600">STEP {index + 1}</p>
            <p className="mb-2 text-sm font-semibold text-warm-gray-900">{step.title}</p>
            <p className="text-sm text-warm-gray-600">{step.body}</p>
          </li>
        ))}
      </ol>
      <div className="mx-auto max-w-4xl text-left">
        <h3 className="mb-3 text-sm font-semibold text-warm-gray-900">Guides for creators and brands</h3>
        <ul className="mb-8 grid gap-2 text-sm sm:grid-cols-2">
          {EMPTY_BOARD_GUIDES.map(guide => <li key={guide.href}><Link prefetch={false} href={guide.href} className="font-medium text-warm-gray-900 underline underline-offset-4">{guide.label}</Link></li>)}
          <li><Link prefetch={false} href="/tutorials" className="font-medium text-warm-gray-900 underline underline-offset-4">All UGC guides and tutorials</Link></li>
        </ul>
      </div>
      <p className="text-center text-sm text-warm-gray-600">Hiring a UGC creator? <Link prefetch={false} href="/post-job" className="ms-1 inline-flex h-9 items-center rounded-[6px] border border-field-line px-3.5 font-medium text-warm-gray-900 hover:bg-peach-100">Post a free job</Link></p>
    </div>
  );
}
