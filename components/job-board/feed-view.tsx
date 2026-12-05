import Link from "@/components/public/link";
import { ArrowLeft, ArrowRight, ChevronDown, Search, X } from "lucide-react";
import type { boardFilterCounts, listBoardJobs, JobFilters } from "@/lib/job-board/search";
import { PAY_LABELS, PAY_TYPES } from "@/lib/job-board/display";
import { MIN_PAY_OPTIONS, minPayLabel } from "@/lib/job-board/pay";
import { NICHES, PLATFORM_TAGS, TAG_INFO, isTag, tagPath } from "@/lib/job-board/tags";
import { AlertSignup } from "./alert-signup";
import { JobTable } from "./job-table";

type FilterKey = "q" | "pay" | "tag" | "minPay" | "sort";
// Rendered as static HTML by the public Worker: every control works as a plain link or form submit.
// basePath is the page the filters stay on: "/", "/jobs", or a tag page ("/ugc-jobs/tiktok", whose tag is fixed).
export function JobFeedView({ filters, result, counts, basePath = "/jobs", fixedTag }: { filters: JobFilters; result: Awaited<ReturnType<typeof listBoardJobs>> | null; counts: Awaited<ReturnType<typeof boardFilterCounts>> | null; basePath?: string; fixedTag?: string }) {
  const tag = isTag(filters.tag) ? filters.tag : "";
  const activeFilters = [
    ...(filters.q ? [{ key: "q" as const, label: `Search: ${filters.q}` }] : []),
    ...(filters.pay ? [{ key: "pay" as const, label: PAY_LABELS[filters.pay] }] : []),
    ...(tag && !fixedTag ? [{ key: "tag" as const, label: TAG_INFO[tag].label }] : []),
    ...(filters.minPay ? [{ key: "minPay" as const, label: minPayLabel(filters.minPay) }] : []),
  ];
  const params = (remove?: FilterKey, change: Partial<Record<FilterKey, string>> = {}) => {
    const query = new URLSearchParams();
    const values: Record<FilterKey, string> = { q: filters.q, pay: filters.pay, tag: fixedTag ? "" : tag, minPay: filters.minPay ? String(filters.minPay) : "", sort: filters.sort || "", ...change };
    const names: Record<FilterKey, string> = { q: "q", pay: "pay", tag: "tag", minPay: "min", sort: "sort" };
    for (const key of Object.keys(names) as FilterKey[]) if (values[key] && key !== remove) query.set(names[key], values[key]);
    return query;
  };
  const filterUrl = (remove?: FilterKey, page?: number, change?: Partial<Record<FilterKey, string>>) => {
    const query = params(remove, change);
    if (page && page > 1) query.set("page", String(page));
    return `${basePath}${query.size ? `?${query}` : ""}#jobs`;
  };
  const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-deep";
  const controlClass = `h-12 min-w-0 w-full rounded-2xl border-[1.5px] border-field-line bg-field px-4 text-base text-warm-gray-800 hover:border-peach-300 ${focusRing}`;
  const pages = result ? Math.ceil(result.total / result.pageSize) : 0;
  const chip = (active: boolean) => `inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border px-4 text-sm font-medium ${focusRing} ${active ? "border-ink bg-ink text-on-ink" : "border-peach-300/70 bg-surface/85 text-warm-gray-700 hover:bg-peach-100"}`;
  const count = (active: boolean) => `rounded-full px-2 py-px text-xs tabular-nums ${active ? "bg-on-ink/15 text-on-ink" : "bg-peach-100 text-clay"}`;
  // Tag chips link to the tag pages. Only tags with live jobs are shown, platforms first.
  const tagChips = [...PLATFORM_TAGS, ...NICHES].filter(item => (counts?.tags?.[item] || 0) > 0 || item === tag)
    .sort((a, b) => (PLATFORM_TAGS.includes(a as never) ? 0 : 1) - (PLATFORM_TAGS.includes(b as never) ? 0 : 1) || (counts?.tags?.[b] || 0) - (counts?.tags?.[a] || 0)).slice(0, 10);
  const sortLink = (value: "" | "pay", label: string) => {
    const active = (filters.sort || "") === value;
    return <Link prefetch={false} href={filterUrl(undefined, undefined, { sort: value })} aria-current={active ? "true" : undefined} className={`inline-flex min-h-8 items-center rounded-full px-2.5 ${active ? "bg-peach-100 font-semibold text-warm-gray-900" : "underline-offset-4 hover:underline"}`}>{label}</Link>;
  };

  return (
    <section id="jobs" aria-label="Browse UGC opportunities" className="relative z-[1] scroll-mt-28 pb-16">
      <div className="container max-w-6xl max-sm:px-3">
        <div className="mb-4 flex items-center gap-2 overflow-x-auto pb-1 text-sm scrollbar-hide max-sm:-mx-3 max-sm:px-4" aria-label="Popular job filters">
          <span className="mr-1 shrink-0 text-[13px] text-warm-gray-600">Jump into</span>
          {[
            { label: "All jobs", count: fixedTag ? undefined : counts?.total, show: true, href: fixedTag ? "/jobs#jobs" : `${basePath}#jobs`, active: !activeFilters.length && !fixedTag },
            { label: "Guaranteed cash", count: fixedTag ? undefined : counts?.cash, show: !counts || counts.cash > 0 || filters.pay === "cash", href: `${basePath}?pay=cash#jobs`, active: filters.pay === "cash" && !filters.q },
            ...tagChips.map(item => ({ label: TAG_INFO[item].label, count: counts?.tags?.[item], show: true, href: `${tagPath(item)}#jobs`, active: item === tag && activeFilters.length === 0 })),
          ].filter(filter => filter.show).map(({ label, count: n, href, active }) => (
            <Link prefetch={false} key={label} href={href} aria-current={active ? "page" : undefined} className={chip(active)}>
              {label}{n !== undefined && <span className={count(active)}>{n}</span>}
            </Link>
          ))}
        </div>

        <div className="overflow-hidden rounded-[28px] border border-peach-200 bg-surface shadow-warm">
          <form key={JSON.stringify([filters.q, filters.pay, filters.minPay, tag, filters.sort])} action={`${basePath}#jobs`} role="search" className="grid gap-2.5 bg-gradient-to-b from-field to-surface p-3.5 sm:grid-cols-2 sm:p-5 lg:grid-cols-[minmax(0,1fr)_200px_180px_auto] lg:items-center">
            {tag && !fixedTag && <input type="hidden" name="tag" value={tag} />}{filters.sort && <input type="hidden" name="sort" value={filters.sort} />}
            <label className="min-w-0 sm:col-span-2 lg:col-span-1">
              <span className="sr-only">Search opportunities</span>
              <span className="relative block"><Search size={18} aria-hidden="true" className="pointer-events-none absolute left-4 top-[15px] text-clay" /><input type="search" enterKeyHint="search" name="q" defaultValue={filters.q} maxLength={100} placeholder="Search roles, brands, keywords…" className={`${controlClass} pl-11`} /></span>
            </label>
            <label className="relative min-w-0">
              <span className="sr-only">Compensation</span>
              <select name="pay" defaultValue={filters.pay} className={`${controlClass} appearance-none pr-10 forced-colors:appearance-auto`}>
                <option value="">All pay types</option>{PAY_TYPES.map(type => <option key={type} value={type}>{PAY_LABELS[type]}</option>)}
              </select>
              <ChevronDown size={16} aria-hidden="true" className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-warm-gray-600 forced-colors:hidden" />
            </label>
            <label className="relative min-w-0">
              <span className="sr-only">Minimum guaranteed pay per video</span>
              <select name="min" defaultValue={filters.minPay ? String(filters.minPay) : ""} className={`${controlClass} appearance-none pr-10 forced-colors:appearance-auto`}>
                <option value="">Any pay per video</option>{MIN_PAY_OPTIONS.map(value => <option key={value} value={value}>{minPayLabel(value)}</option>)}
              </select>
              <ChevronDown size={16} aria-hidden="true" className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-warm-gray-600 forced-colors:hidden" />
            </label>
            <button className={`primary-action inline-flex h-12 items-center justify-center gap-2 rounded-2xl px-6 text-[15px] font-semibold sm:col-span-2 lg:col-span-1 ${focusRing}`}>Search jobs</button>
          </form>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-peach-100 px-4 py-3 text-[13px] text-warm-gray-600 sm:px-6">
            <p>{result ? <><span className="font-semibold tabular-nums text-warm-gray-900">{result.total}</span> {result.total === 1 ? "opportunity" : "opportunities"}{activeFilters.length > 0 ? " found" : " to explore"}</> : "UGC opportunities"}</p>
            {result && result.total > 1 && <p className="flex items-center gap-1"><span>Sort:</span>{sortLink("", "Featured, then newest")}{sortLink("pay", "Highest pay")}</p>}
            {activeFilters.length > 0 && <div className="flex flex-wrap items-center gap-2">{activeFilters.map(filter => <Link prefetch={false} key={filter.key} href={filterUrl(filter.key)} aria-label={`Remove ${filter.label} filter`} className="inline-flex min-h-8 max-w-full items-center gap-1.5 rounded-full bg-peach-100 px-3 text-[13px] font-medium text-clay hover:bg-peach-200"><span className="truncate">{filter.label}</span><X size={12} aria-hidden="true" className="shrink-0" /></Link>)}<Link prefetch={false} href={`${basePath}${filters.sort ? `?sort=${filters.sort}` : ""}#jobs`} className="inline-flex min-h-8 items-center px-1 font-semibold text-clay hover:underline">Clear all</Link></div>}
          </div>

          {!result ? <div role="alert" className="border-t border-peach-100 px-6 py-14 text-center"><h2 className="mb-3 text-3xl">Jobs are temporarily unavailable</h2><p className="text-sm text-warm-gray-600">Please try again shortly.</p></div> : !result.jobs.length ? activeFilters.length ? <div className="border-t border-peach-100 px-6 py-14 text-center">
            <h2 className="mb-3 text-3xl">No matching opportunities</h2>
            <p className="mx-auto mb-6 max-w-md text-sm text-warm-gray-600">Try another keyword or clear your filters.</p>
            <Link prefetch={false} href={`${basePath}#jobs`} className="inline-flex min-h-11 items-center rounded-full border border-warm-gray-200 px-5 text-sm font-medium hover:bg-peach-100">Clear filters</Link>
          </div> : fixedTag ? <div className="border-t border-peach-100 px-6 py-14 text-center">
            <h2 className="mb-3 text-3xl">No {TAG_INFO[fixedTag as keyof typeof TAG_INFO]?.label || ""} jobs right now</h2>
            <p className="mx-auto mb-6 max-w-md text-sm text-warm-gray-600">New briefs are reviewed every day. Get them by email below, or browse every open job.</p>
            <Link prefetch={false} href="/jobs#jobs" className="inline-flex min-h-11 items-center rounded-full border border-warm-gray-200 px-5 text-sm font-medium hover:bg-peach-100">Browse all jobs</Link>
          </div> : <EmptyBoard /> : <JobTable jobs={result.jobs} />}

          {result && result.total > result.pageSize && <nav aria-label="Job pagination" className="flex items-center justify-between gap-2 border-t border-peach-100 px-3 py-3 text-sm sm:px-6">
            {result.page > 1 ? <Link prefetch={false} href={filterUrl(undefined, result.page - 1)} className="inline-flex min-h-11 items-center gap-2 rounded-full border-[1.5px] border-field-line bg-surface px-4 font-medium hover:bg-peach-100"><ArrowLeft size={15} aria-hidden="true" />Previous</Link> : <span className="inline-flex min-h-11 items-center gap-2 px-4 text-warm-gray-400"><ArrowLeft size={15} aria-hidden="true" />Previous</span>}
            <span className="tabular-nums text-warm-gray-600">Page {result.page} of {pages}</span>
            {result.page * result.pageSize < result.total ? <Link prefetch={false} href={filterUrl(undefined, result.page + 1)} className="inline-flex min-h-11 items-center gap-2 rounded-full border-[1.5px] border-field-line bg-surface px-4 font-medium hover:bg-peach-100">Next<ArrowRight size={15} aria-hidden="true" /></Link> : <span className="inline-flex min-h-11 items-center gap-2 px-4 text-warm-gray-400">Next<ArrowRight size={15} aria-hidden="true" /></span>}
          </nav>}
        </div>
        {result && <AlertSignup filters={filters} />}
        {basePath === "/jobs" && <p className="mt-5 text-center text-sm"><Link prefetch={false} href="/apply-profile" className="font-medium text-rose-deep underline underline-offset-4">Create your quick-apply profile</Link></p>}
        <p className="mt-4 text-center text-xs text-warm-gray-600">Free to browse · Reviewed before publication · Quick apply by email where accepted</p>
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
    <div className="border-t border-peach-100 px-6 py-12 sm:px-10">
      <div className="text-center">
        <h2 className="mb-3 text-3xl">New opportunities are on the way</h2>
        <p className="mx-auto mb-8 max-w-xl text-sm text-warm-gray-600">We’re reviewing the first briefs. Here’s how the board works and how to get ready before they go live.</p>
      </div>
      <h3 className="sr-only">How the job board works</h3>
      <ol className="mx-auto mb-8 grid max-w-4xl gap-4 text-left sm:grid-cols-3">
        {EMPTY_BOARD_STEPS.map((step, index) => (
          <li key={step.title} className="rounded-2xl bg-peach-100/60 p-4">
            <p className="mb-1 text-xs font-semibold tabular-nums text-warm-gray-600">Step {index + 1}</p>
            <p className="mb-2 text-sm font-semibold text-warm-gray-900">{step.title}</p>
            <p className="text-sm text-warm-gray-600">{step.body}</p>
          </li>
        ))}
      </ol>
      <div className="mx-auto max-w-4xl text-left">
        <h3 className="mb-3 text-sm font-semibold text-warm-gray-900">Guides for creators and brands</h3>
        <ul className="mb-8 grid gap-2 text-sm sm:grid-cols-2">
          {EMPTY_BOARD_GUIDES.map(guide => <li key={guide.href}><Link prefetch={false} href={guide.href} className="font-medium text-rose-deep underline underline-offset-4">{guide.label}</Link></li>)}
          <li><Link prefetch={false} href="/tutorials" className="font-medium text-rose-deep underline underline-offset-4">All UGC guides and tutorials</Link></li>
        </ul>
      </div>
      <p className="text-center text-sm text-warm-gray-600">Hiring a UGC creator? <Link prefetch={false} href="/post-job" className="ms-1 inline-flex min-h-11 items-center rounded-full border border-warm-gray-200 px-5 font-medium text-warm-gray-900 hover:bg-peach-100">Post a free job</Link></p>
    </div>
  );
}
