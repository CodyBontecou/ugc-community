import Link from "@/components/public/link";
import { ArrowLeft, ArrowRight, Check, ChevronDown, Search, X } from "lucide-react";
import type { boardFilterCounts, listBoardJobs, JobFilters } from "@/lib/job-board/search";
import { PAY_LABELS, PAY_TYPES } from "@/lib/job-board/display";
import { JobTable } from "./job-table";
import { EmailSignup } from "@/components/email/email-signup";
import { describeAlert } from "@/lib/job-board/alert-terms";
import { MIN_PAY_OPTIONS, SORTS, SORT_LABELS, minPayLabel, sortValue } from "@/lib/job-board/pay";
import { NICHES, PLATFORM_TAGS, TAG_INFO, isTag } from "@/lib/job-board/tags";

type Query = { q?: string; pay?: string; tag?: string; minPay?: number | null; sort?: string; page?: number };

// Rendered as static HTML by the public Worker: every control works as a plain link or form submit.
// basePath is the page the filters stay on: "/", "/jobs", or a tag page ("/ugc-jobs/tiktok"), whose tag is fixed.
export function JobFeedView({ filters, result, counts, basePath = "/jobs", fixedTag }: { filters: JobFilters; result: Awaited<ReturnType<typeof listBoardJobs>> | null; counts: Awaited<ReturnType<typeof boardFilterCounts>> | null; basePath?: string; fixedTag?: string }) {
  const tag = isTag(filters.tag) ? filters.tag : "";
  const current: Query = { q: filters.q, pay: filters.pay, tag: fixedTag ? "" : tag, minPay: filters.minPay, sort: filters.sort };
  const activeFilters = [
    ...(filters.q ? [{ key: "q", label: `Search: ${filters.q}` }] : []),
    ...(filters.pay ? [{ key: "pay", label: PAY_LABELS[filters.pay] }] : []),
    ...(tag && !fixedTag ? [{ key: "tag", label: TAG_INFO[tag].label }] : []),
    ...(filters.minPay ? [{ key: "minPay", label: minPayLabel(filters.minPay) }] : []),
  ] as { key: keyof Query; label: string }[];
  const url = (next: Query) => {
    const query = new URLSearchParams();
    if (next.q) query.set("q", next.q);
    if (next.pay) query.set("pay", next.pay);
    if (next.tag) query.set("tag", next.tag);
    if (next.minPay) query.set("min", String(next.minPay));
    if (next.sort) query.set("sort", next.sort);
    if (next.page && next.page > 1) query.set("page", String(next.page));
    return `${basePath}${query.size ? `?${query}` : ""}#jobs`;
  };
  const filterUrl = (remove?: keyof Query, page?: number) => url({ ...current, ...(remove ? { [remove]: undefined } : {}), page });
  // Tag chips link to the tag pages. Only tags with live jobs are shown, platforms first.
  const tagChips = [...PLATFORM_TAGS, ...NICHES].filter(item => (counts?.tags?.[item] || 0) > 0 || item === tag)
    .sort((a, b) => (PLATFORM_TAGS.includes(a as never) ? 0 : 1) - (PLATFORM_TAGS.includes(b as never) ? 0 : 1) || (counts?.tags?.[b] || 0) - (counts?.tags?.[a] || 0)).slice(0, 10);
  // With a search or filter on, the sign-up band offers an alert for exactly that search.
  const searched = Boolean(filters.q || filters.pay || tag || filters.minPay);
  const alert = searched ? { q: filters.q, pay: filters.pay, tag, minPay: filters.minPay ?? null, label: describeAlert({ q: filters.q, pay: filters.pay, tag, minPay: filters.minPay }) } : undefined;
  const pages = result ? Math.ceil(result.total / result.pageSize) : 0;
  const sort = sortValue(filters.sort);
  // Category chips filter in place (/jobs?tag=tiktok) and keep the search, pay filters and sort, so the page doesn't
  // jump to a differently laid out tag page. From a tag page they lead to /jobs with the same filters.
  const chipUrl = (item: string) => fixedTag ? `/jobs${url({ ...current, tag: item, page: undefined }).slice(basePath.length)}` : url({ ...current, tag: item, page: undefined });
  const pill = "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-[13px]";
  const pillOn = "border-ink bg-ink font-medium text-on-ink";
  const pillOff = "border-field-line bg-surface text-warm-gray-700 hover:border-field-line-strong hover:text-warm-gray-900";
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

        <div data-feed-nav className="mb-3 flex flex-wrap items-center gap-2">
          <form key={JSON.stringify([filters.q, filters.pay, filters.minPay, tag, filters.sort])} action={`${basePath}#jobs`} role="search" className="relative min-w-[min(100%,240px)] flex-[1_1_320px]">
            <label><span className="sr-only">Search jobs</span>
              <Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-warm-gray-500" />
              <input type="search" enterKeyHint="search" name="q" defaultValue={filters.q} maxLength={100} autoComplete="off" placeholder="Search briefs, brands, platforms…" className="h-10 w-full rounded-[8px] border border-field-line bg-surface pl-9 pr-3 text-sm text-warm-gray-900 placeholder:text-warm-gray-500 hover:border-field-line-strong max-sm:h-11 max-sm:text-base" />
            </label>
            {filters.pay && <input type="hidden" name="pay" value={filters.pay} />}
            {tag && !fixedTag && <input type="hidden" name="tag" value={tag} />}
            {filters.minPay && <input type="hidden" name="min" value={filters.minPay} />}
            {filters.sort && <input type="hidden" name="sort" value={filters.sort} />}
            <button type="submit" className="sr-only">Search jobs</button>
          </form>
          <div className="flex w-full gap-2 sm:contents">
          <Menu label="Pay type" value={filters.pay ? PAY_LABELS[filters.pay] : ""} placeholder="Any pay type" items={[{ label: "Any pay type", href: url({ ...current, pay: "", page: undefined }), active: !filters.pay, count: counts?.total },
            ...PAY_TYPES.filter(type => type !== "unspecified").map(type => ({ label: PAY_LABELS[type], href: url({ ...current, pay: type, page: undefined }), active: filters.pay === type, count: counts?.pay?.[type] ?? 0 }))]} />
          <Menu label="Min pay" value={filters.minPay ? minPayLabel(filters.minPay) : ""} placeholder="Any amount" items={[{ label: "Any amount", href: url({ ...current, minPay: null, page: undefined }), active: !filters.minPay },
            ...MIN_PAY_OPTIONS.map(value => ({ label: minPayLabel(value), href: url({ ...current, minPay: value, page: undefined }), active: filters.minPay === value }))]}
            note="Guaranteed pay per video, converted to USD." panelClass="max-sm:left-auto max-sm:right-0" />
          <Menu label="Sort" value={SORT_LABELS[sort]} align="right" className="sm:ml-auto" items={SORTS.map(value => ({ label: SORT_LABELS[value], href: url({ ...current, sort: value, page: undefined }), active: sort === value }))} />
          </div>
        </div>

        {tagChips.length > 0 && <nav data-feed-nav aria-label="Platforms and niches" className="-mx-4 mb-3 flex gap-1.5 overflow-x-auto px-4 scrollbar-hide max-sm:[mask-image:linear-gradient(to_right,#000_85%,transparent)] sm:mx-0 sm:flex-wrap sm:px-0">
          <Link prefetch={false} href={chipUrl("")} aria-current={!(fixedTag || tag) ? "page" : undefined} className={`${pill} ${!(fixedTag || tag) ? pillOn : pillOff}`}>All categories</Link>
          {tagChips.map(item => { const active = item === (fixedTag || tag); return <Link prefetch={false} key={item} href={chipUrl(item)} aria-current={active ? "page" : undefined} className={`${pill} ${active ? pillOn : pillOff}`}>{TAG_INFO[item].label}<span className={`tabular-nums text-xs ${active ? "opacity-70" : "text-warm-gray-500"}`}>{counts?.tags?.[item] ?? ""}</span></Link>; })}
        </nav>}

        {result && <div data-feed-nav className="mb-3 flex min-h-7 flex-wrap items-center gap-2 text-[13px] text-warm-gray-600">
          <span aria-live="polite"><span className="font-medium tabular-nums text-warm-gray-900">{result.total}</span> {result.total === 1 ? "job" : "jobs"}{sort ? <> · {SORT_LABELS[sort].toLowerCase()}</> : ""}</span>
          {fixedTag && <Link prefetch={false} href={chipUrl("")} aria-label={`Remove ${TAG_INFO[fixedTag as keyof typeof TAG_INFO]?.label} filter`} className="inline-flex h-7 max-w-full items-center gap-1.5 rounded-full bg-peach-100 pl-2.5 pr-2 text-warm-gray-900 hover:bg-peach-200"><span className="truncate">{TAG_INFO[fixedTag as keyof typeof TAG_INFO]?.label}</span><X size={12} aria-hidden="true" className="shrink-0 opacity-60" /></Link>}
          {activeFilters.map(filter => <Link prefetch={false} key={filter.key} href={filterUrl(filter.key)} aria-label={`Remove ${filter.label} filter`} className="inline-flex h-7 max-w-full items-center gap-1.5 rounded-full bg-peach-100 pl-2.5 pr-2 text-warm-gray-900 hover:bg-peach-200"><span className="truncate">{filter.label}</span><X size={12} aria-hidden="true" className="shrink-0 opacity-60" /></Link>)}
          {activeFilters.length > 0 && <Link prefetch={false} href={`${basePath}#jobs`} className="inline-flex min-h-7 items-center px-1 font-medium text-warm-gray-900 underline underline-offset-4">Clear all</Link>}
        </div>}

        <div className="overflow-hidden rounded-[12px] border border-field-line bg-surface">
          {!result ? <div role="alert" className="px-5 py-12 text-center"><h2 className="mb-1.5 text-[15px] font-medium tracking-normal">Jobs are temporarily unavailable</h2><p className="text-sm text-warm-gray-600">Please try again shortly.</p></div> : !result.jobs.length ? activeFilters.length ? <div className="px-5 py-12 text-center">
            <h2 className="mb-1.5 text-[15px] font-medium tracking-normal">No jobs match these filters</h2>
            <p className="mb-4 text-sm text-warm-gray-600">Try another pay type, or clear the search. New briefs arrive every week.</p>
            <div data-feed-nav className="flex flex-wrap justify-center gap-2">
              <Link prefetch={false} href={`${basePath}#jobs`} className="inline-flex h-10 items-center rounded-[6px] border border-field-line bg-surface px-3.5 text-sm hover:bg-peach-100">Clear All</Link>
              <a href="#alerts" className="inline-flex h-10 items-center rounded-[6px] bg-ink px-3.5 text-sm font-medium text-on-ink hover:bg-ink-hover">Email Me New Jobs</a>
            </div>
          </div> : fixedTag ? <div className="px-5 py-12 text-center">
            <h2 className="mb-1.5 text-[15px] font-medium tracking-normal">No {TAG_INFO[fixedTag as keyof typeof TAG_INFO]?.label || ""} jobs right now</h2>
            <p className="mb-4 text-sm text-warm-gray-600">New briefs are reviewed every day. Get them by email below, or browse every open job.</p>
            <div className="flex flex-wrap justify-center gap-2">
              <Link prefetch={false} href="/jobs#jobs" className="inline-flex h-10 items-center rounded-[6px] border border-field-line bg-surface px-3.5 text-sm hover:bg-peach-100">Browse All Jobs</Link>
              <a href="#alerts" className="inline-flex h-10 items-center rounded-[6px] bg-ink px-3.5 text-sm font-medium text-on-ink hover:bg-ink-hover">Email Me New Jobs</a>
            </div>
          </div> : <EmptyBoard /> : <JobTable jobs={result.jobs} sort={sort} sortUrl={value => url({ ...current, sort: value, page: undefined })} />}

          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-[13px] text-warm-gray-600 sm:px-5">
            <span>Free to browse · Reviewed before publication · Quick apply by email where accepted</span>
            {result && result.total > result.pageSize && <nav data-feed-nav aria-label="Job pagination" className="flex items-center gap-2">
              {result.page > 1 ? <Link prefetch={false} href={filterUrl(undefined, result.page - 1)} className={pageLink}><ArrowLeft size={14} aria-hidden="true" />Previous</Link> : <span className="inline-flex h-8 items-center gap-1.5 px-3 text-warm-gray-400"><ArrowLeft size={14} aria-hidden="true" />Previous</span>}
              <span className="font-mono text-xs">{result.page} / {pages}</span>
              {result.page * result.pageSize < result.total ? <Link prefetch={false} href={filterUrl(undefined, result.page + 1)} className={pageLink}>Next<ArrowRight size={14} aria-hidden="true" /></Link> : <span className="inline-flex h-8 items-center gap-1.5 px-3 text-warm-gray-400">Next<ArrowRight size={14} aria-hidden="true" /></span>}
            </nav>}
          </div>
        </div>
        <EmailSignup id="alerts" source="feed" alert={fixedTag && !searched ? { q: "", pay: "", tag: fixedTag, minPay: null, label: describeAlert({ q: "", pay: "", tag: fixedTag }) } : alert} />
        {basePath === "/jobs" && <p className="mt-5 text-center text-sm"><Link prefetch={false} href="/apply-profile" className="font-medium text-warm-gray-900 underline underline-offset-4">Create your quick-apply profile</Link></p>}
      </div>
    </section>
  );
}

type MenuItem = { label: string; href: string; active: boolean; count?: number };

/** A filter dropdown that needs no JavaScript: a <details> disclosure of links. The trigger fills in when a value is set. */
function Menu({ label, value, placeholder, items, note, align = "left", className = "", panelClass = "" }: { label: string; value: string; placeholder?: string; items: MenuItem[]; note?: string; align?: "left" | "right"; className?: string; panelClass?: string }) {
  const set = Boolean(value) && Boolean(placeholder);
  return (
    <details data-menu className={`group relative min-w-0 max-sm:flex-1 sm:shrink-0 ${className}`}>
      <summary className={`flex h-10 cursor-pointer list-none items-center gap-1.5 rounded-[8px] border px-3 text-sm max-sm:h-11 [&::-webkit-details-marker]:hidden ${set ? "border-ink bg-ink text-on-ink" : "border-field-line bg-surface text-warm-gray-900 hover:border-field-line-strong"}`}>
        <span className={`whitespace-nowrap ${set ? "opacity-70 max-sm:hidden" : "text-warm-gray-500"} ${placeholder ? "" : "max-sm:hidden"}`}>{label}{placeholder ? "" : ":"}</span>
        {(value || !placeholder) && <span className="min-w-0 flex-1 truncate font-medium">{value}</span>}
        <ChevronDown size={14} aria-hidden="true" className="ml-auto shrink-0 opacity-60 transition-transform group-open:rotate-180" />
      </summary>
      <div className={`absolute top-[calc(100%+6px)] z-20 min-w-[220px] rounded-[10px] border border-field-line bg-surface p-1 shadow-[0_8px_24px_rgba(26,22,20,0.12)] ${align === "right" ? "right-0" : "left-0"} ${panelClass} max-sm:max-w-[calc(100vw-32px)]`}>
        <ul>
          {items.map(item => <li key={item.label}><Link prefetch={false} href={item.href} aria-current={item.active ? "true" : undefined} className={`flex min-h-9 items-center gap-2 rounded-[6px] px-2.5 text-sm hover:bg-peach-100 ${item.active ? "font-medium text-warm-gray-900" : "text-warm-gray-700"} ${item.count === 0 && !item.active ? "!text-warm-gray-500" : ""}`}>
            <Check size={14} aria-hidden="true" className={item.active ? "" : "invisible"} />
            <span className="flex-1 whitespace-nowrap">{item.label}</span>
            {item.count !== undefined && <span className="text-xs tabular-nums text-warm-gray-500">{item.count}</span>}
          </Link></li>)}
        </ul>
        {note && <p className="border-t border-field-line px-2.5 pb-1.5 pt-2 text-xs text-warm-gray-500">{note}</p>}
      </div>
    </details>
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
