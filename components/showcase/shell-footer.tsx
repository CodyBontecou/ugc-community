import { Plus, Search } from "lucide-react";
import { ThemeSwitch } from "@/components/theme-switch";
import { NICHES, PLATFORM_TAGS, TAG_INFO, tagPath } from "@/lib/job-board/tags";

/** TrustMRR's site navigation lives in the footer, inside the center column (the fixed rails cover the page edges). */
const COLUMNS: [string, [string, string][]][] = [
  ["Navigation", [["/jobs", "Browse jobs"], ["/post-job", "Post a job"], ["/advertise", "Feature a job"], ["/ugc-creators", "Creators"], ["/apply-profile", "Quick-apply profile"], ["/alerts", "Job alerts"], ["/dashboard", "Dashboard"], ["/tutorials", "Guides"]]],
  ["Browse jobs", [...PLATFORM_TAGS, ...NICHES.slice(0, 6)].map(tag => [tagPath(tag), `${TAG_INFO[tag].label} jobs`] as [string, string])],
  ["API", [["/docs", "Documentation"], ["/openapi.json", "OpenAPI"], ["/guide", "Agent guide"], ["/mcp", "MCP server"], ["/jobs.rss", "RSS feed"]]],
  ["ugc.community", [["/about", "About"], ["/contact", "Contact"], ["/#faq", "FAQ"], ["/privacy", "Privacy"], ["/terms", "Terms"]]],
];

export function SearchBar({ big = false }: { big?: boolean }) {
  return <div className="flex w-full max-w-[560px] flex-col gap-2 sm:flex-row">
    <form action="/jobs" role="search" className="relative flex-1">
      <label><span className="sr-only">Search jobs</span>
        <Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-warm-gray-500" />
        <input type="search" name="q" maxLength={100} enterKeyHint="search" autoComplete="off" placeholder={'"TikTok over $100/video"'} className={`${big ? "h-11" : "h-10"} w-full rounded-[8px] border border-field-line bg-surface pl-10 pr-3 text-[15px] text-warm-gray-900 placeholder:text-warm-gray-500 hover:border-field-line-strong`} />
      </label>
      <button type="submit" className="sr-only">Search</button>
    </form>
    <a href="/post-job" className={`primary-action inline-flex ${big ? "h-11" : "h-10"} shrink-0 items-center justify-center gap-1.5 rounded-[8px] px-4 text-[14px] font-medium`}><Plus size={15} aria-hidden="true" />Post a job</a>
  </div>;
}

export function ShellFooter({ total }: { total?: number }) {
  return <footer className="mt-16 border-t border-field-line pb-10 pt-12">
    <div className="flex flex-col items-center gap-5 text-center">
      <a href="/" className="inline-flex items-center gap-2 rounded-[8px] border border-field-line bg-surface px-3 py-1.5 text-[15px] font-bold">
        {/* eslint-disable-next-line @next/next/no-img-element -- Static public asset; the Worker HTML has no image optimizer. */}
        <img src="/brand/icon.svg" alt="" width={18} height={18} />ugc.community
      </a>
      <h2 className="text-[clamp(1.5rem,3vw,2rem)] font-bold leading-tight tracking-[-0.03em]">The database of paid UGC jobs</h2>
      <SearchBar />
      <a href="/jobs" className="text-[14px] text-warm-gray-600 underline underline-offset-4 hover:text-warm-gray-900">Browse {total ? `${total} ` : ""}open jobs</a>
    </div>
    <nav aria-label="Site" className="mt-12 grid grid-cols-2 gap-8 text-[13px] sm:grid-cols-4">
      {COLUMNS.map(([title, links]) => <div key={title}>
        <h3 className="mb-3 text-[13px] font-bold">{title}</h3>
        <ul className="flex flex-col gap-1.5">{links.map(([href, label]) => <li key={href}><a href={href} className="inline-flex min-h-7 items-center text-warm-gray-600 hover:text-warm-gray-900">{label}</a></li>)}</ul>
      </div>)}
    </nav>
    <div className="mt-10 flex flex-col gap-4 border-t border-field-line pt-6 text-[12px] text-warm-gray-600 sm:flex-row sm:items-center sm:justify-between">
      <p>&copy; {new Date().getFullYear()} ugc.community. Every job reviewed before it’s listed.</p>
      <ThemeSwitch />
    </div>
  </footer>;
}
