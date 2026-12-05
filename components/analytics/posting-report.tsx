import Link from "next/link";
import type { PostingConversions } from "@/lib/analytics/conversions";
import type { PostingReport } from "@/lib/analytics/postings";
import { FeatureButton } from "@/components/job-board/feature-button";
import { UpgradeButton } from "@/components/job-board/upgrade-button";
import { UPGRADES, UPGRADE_KINDS } from "@/lib/job-board/upgrade-terms";
import type { PostingRow } from "@/lib/analytics/postings";
const shortDate = (value: string) => new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(value));
function FeatureState({ job, now }: { job: PostingRow; now: string }) {
  if (job.featuredRefundedAt) return <span className="rounded-full bg-warm-gray-100 px-3 py-2 text-xs">Feature refunded</span>;
  if (job.featuredUntil && job.featuredUntil > now) return <span className="rounded-full bg-peach-200 px-3 py-2 text-xs font-medium text-rose">Featured until {shortDate(job.featuredUntil)}</span>;
  if (job.featuredUntil) return <span className="rounded-full bg-warm-gray-100 px-3 py-2 text-xs">Feature ended {shortDate(job.featuredUntil)}</span>;
  if (job.featuredPaidAt) return <span className="rounded-full bg-peach-200 px-3 py-2 text-xs font-medium text-rose">Featured once approved</span>;
  if (["pending_review", "published"].includes(job.status) && !(job.closingAt && job.closingAt <= now)) return <FeatureButton jobId={job.id} />;
  return null;
}
/** Highlight and auto-bump: their state, or a button to buy one. */
function UpgradeStates({ job, now }: { job: PostingRow; now: string }) {
  const open = ["pending_review", "published"].includes(job.status) && !(job.closingAt && job.closingAt <= now);
  const pending = (job.pendingUpgrades || "").split(",");
  const until = { highlight: job.highlightUntil, bump: job.bumpUntil };
  const states = UPGRADE_KINDS.map(kind => {
    const name = UPGRADES[kind].name;
    if (until[kind] && until[kind]! > now) return <span key={kind} className="rounded-full bg-peach-200 px-3 py-2 text-xs font-medium text-rose">{name} until {shortDate(until[kind]!)}</span>;
    if (pending.includes(kind)) return <span key={kind} className="rounded-full bg-peach-200 px-3 py-2 text-xs font-medium text-rose">{name} once approved</span>;
    return open ? <UpgradeButton key={kind} jobId={job.id} kind={kind} /> : null;
  }).filter(Boolean);
  return states.length ? <div className="mt-4 flex flex-wrap items-start gap-3 border-t border-warm-gray-100 pt-4">{states}</div> : null;
}
const panel = "rounded-2xl border border-warm-gray-200 bg-surface p-4 sm:p-6";
const number = (n: number) => new Intl.NumberFormat("en-US").format(n);
function delta(now: number, before: number) {
  if (!before) return now ? "No previous activity" : "No change";
  const percent = Math.round((now - before) / before * 100);
  return `${percent > 0 ? "+" : ""}${percent}% vs previous period`;
}
function percent(value: number | null) {
  return value === null ? "—" : `${value.toLocaleString("en-US", { maximumFractionDigits: 1 })}%`;
}
function ConversionRates({ current, previous }: { current: PostingConversions; previous?: PostingConversions }) {
  return <dl className="mt-4 grid gap-4 sm:grid-cols-3">{([
    ["View to brief", "briefRate", "opened"], ["View to apply click", "applyRate", "applied"], ["View to email send", "emailRate", "sent"],
  ] as const).map(([label, metric, count]) => <div key={metric} className="min-w-0">
    <dt className="text-sm text-warm-gray-600">{label}</dt><dd className="mt-2 text-2xl font-semibold tabular-nums">{percent(current[metric])}</dd>
    <dd className="mt-2 text-xs text-warm-gray-600">{current.impressions ? `${number(current[count])} of ${number(current.impressions)} viewed listing sessions` : "No measured views yet"}</dd>
    {previous && <dd className="mt-2 text-xs text-warm-gray-600">{current[metric] !== null && previous[metric] !== null ? `${Math.round((current[metric]! - previous[metric]!) * 10) / 10} percentage points vs previous period` : current[metric] === null ? "No measured views this period" : "No previous view baseline"}</dd>}
  </div>)}</dl>;
}
export function PostingReportView({ report, featured, upgrade }: { report: PostingReport; featured?: string; upgrade?: string }) {
  function url(days = report.days, page = 1, job: string | null = report.jobId) {
    const params = new URLSearchParams({ days: String(days) });
    if (page > 1) params.set("page", String(page));
    if (job) params.set("job", job);
    return `?${params}`;
  }
  const selected = report.jobId ? report.jobs[0] : null;
  return <div className="mx-auto max-w-6xl space-y-6 sm:space-y-8">
    {featured === "success" && <aside role="status" className="rounded-2xl border border-warm-gray-200 bg-peach-100 p-4 text-sm text-warm-gray-700">Payment received. Your listing will be featured for its first 14 days after it’s published, and refunded automatically if it isn’t approved. It can take a minute to show here.</aside>}
    {upgrade === "success" && <aside role="status" className="rounded-2xl border border-warm-gray-200 bg-peach-100 p-4 text-sm text-warm-gray-700">Payment received. Your add-on starts when the listing is published (right away if it already is), and is refunded automatically if it isn’t approved. It can take a minute to show here.</aside>}
    {(featured === "cancelled" || upgrade === "cancelled") && <aside role="status" className="rounded-2xl border border-warm-gray-200 bg-surface p-4 text-sm text-warm-gray-700">Checkout cancelled. You weren’t charged, and your listing is unchanged.</aside>}
    <header><div className="flex flex-wrap items-start justify-between gap-4"><div className="min-w-0"><h1 className="break-words text-3xl sm:text-4xl">{selected ? selected.title : "Your job postings"}</h1><p className="mt-2 text-sm text-warm-gray-600">See how creators engage with {selected ? "this listing" : "the jobs you posted"}.</p></div><Link href="/post-job" className="inline-flex min-h-11 shrink-0 items-center rounded-full border border-warm-gray-200 bg-surface px-4 py-2 text-sm font-semibold hover:bg-peach-100 focus-visible:outline-2 focus-visible:outline-offset-2">{report.totalJobs ? "Post another job" : "Post a job"}</Link></div>
      {selected && <Link href={url(report.days, 1, null)} className="mt-4 inline-flex min-h-11 items-center text-sm underline underline-offset-4">All your postings</Link>}
      <nav aria-label="Posting analytics period" className="mt-4 flex flex-wrap gap-2">{[7, 30, 90].map(days => <Link key={days} href={url(days)} aria-current={report.days === days ? "page" : undefined} className={`rounded-lg border px-3 py-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 ${report.days === days ? "border-ink bg-ink text-on-ink hover:bg-ink-hover" : "border-warm-gray-200 bg-surface hover:bg-warm-gray-100"}`}>Last {days} days</Link>)}</nav>
      <p className="mt-4 text-xs text-warm-gray-600">Rolling window ending {new Date(report.endsAt).toLocaleString("en-US", { timeZone: "America/Puerto_Rico", dateStyle: "medium", timeStyle: "short" })} · Puerto Rico time</p>
    </header>
    {!report.totalJobs ? <section className={panel}><h2 className="text-2xl">Your first posting starts here</h2><p className="mt-3 text-sm text-warm-gray-600">Jobs submitted from this account will appear here, including those awaiting review. Post a job to start measuring interest.</p><Link href="/post-job" className="mt-4 inline-flex min-h-11 items-center text-sm underline underline-offset-4">Post a free job</Link></section> : <>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{([['Listing impressions', 'impressions'], ['Brief opens', 'briefs'], ['Apply clicks', 'clicks'], ['Email applications sent', 'sent']] as const).map(([label, metric]) => <section key={metric} className={panel}><h2 className="text-sm text-warm-gray-600">{label}</h2><p className="mt-3 text-3xl font-semibold tabular-nums">{number(report.current[metric])}</p><p className="mt-2 text-xs text-warm-gray-600">{delta(report.current[metric], report.previous[metric])}</p></section>)}</div>
      {!report.current.impressions && !report.current.briefs && !report.current.clicks && !report.current.sent && <aside className="rounded-2xl border border-warm-gray-200 bg-peach-100 p-4 text-sm text-warm-gray-700">No measured activity in this period. Pending listings need approval before publication. Analytics covers only visitors who allow tracking, and earlier traffic cannot be reconstructed.</aside>}
      <section className={panel}><h2 className="text-2xl">How views lead to applications</h2><p className="mt-2 max-w-3xl text-sm text-warm-gray-600">An impression counts when at least half of a listing summary is visible for one second in an active tab. Each listing counts once per anonymous session.</p><ConversionRates current={report.conversions} previous={report.previousConversions} /><p className="mt-4 text-xs leading-5 text-warm-gray-600">Each rate measures an action after a view of the same listing in the same session. Creators can apply without opening a brief. External apply clicks show intent; completed applications on another website are unknown. Rates exclude activity without a measured view, including traffic before impression tracking began.</p></section>
      <section className={panel}><div className="flex flex-wrap justify-between gap-3"><h2 className="text-2xl">{selected ? "Listing activity" : `Your listings (${number(report.totalJobs)})`}</h2><a href={`/api/analytics/postings${url()}`} download="ugc-posting-analytics.json" className="inline-flex min-h-11 items-center text-sm underline underline-offset-4">Download report (JSON)</a></div>
        <ul className="mt-4 space-y-4">{report.jobs.map(job => {
          const status = job.status === "published" && job.closingAt && job.closingAt <= report.endsAt ? "Closed" : ({ pending_review: "Awaiting review", published: "Published", rejected: "Not approved", closed: "Closed" }[job.status] || "Unavailable");
          return <li key={job.id} className="rounded-xl border border-warm-gray-200 p-4"><div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0 flex-1"><h3 className="break-words text-xl"><Link href={url(report.days, 1, job.id)} className="underline decoration-warm-gray-200 underline-offset-4 hover:decoration-warm-gray-700">{job.title}</Link></h3><p className="mt-2 break-words text-sm text-warm-gray-600">{job.company}</p></div><span className="flex flex-wrap items-start gap-2"><span className="rounded-full bg-warm-gray-100 px-3 py-2 text-xs">{status}</span><FeatureState job={job} now={report.endsAt} /></span></div><dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-5">{([["Impressions", job.impressions], ["Brief opens", job.briefs], ["Apply clicks", job.clicks], ["Emails sent", job.sent], ["Sessions", job.sessions]] as const).map(([label, value]) => <div key={label}><dt className="text-xs text-warm-gray-600">{label}</dt><dd className="mt-2 text-xl font-semibold tabular-nums">{number(value)}</dd></div>)}</dl><ConversionRates current={job.conversions} /><UpgradeStates job={job} now={report.endsAt} /></li>;
        })}</ul>
        {report.totalJobs > report.pageSize && <nav aria-label="Your postings pagination" className="mt-6 flex items-center justify-between gap-4 text-sm">{report.page > 1 ? <Link href={url(report.days, report.page - 1)} className="inline-flex min-h-11 items-center underline">Previous</Link> : <span />}<span>Page {report.page} of {Math.ceil(report.totalJobs / report.pageSize)}</span>{report.page * report.pageSize < report.totalJobs ? <Link href={url(report.days, report.page + 1)} className="inline-flex min-h-11 items-center underline">Next</Link> : <span />}</nav>}
      </section>
      <section className={panel}><h2 className="text-2xl">Daily activity</h2><p className="mt-2 text-sm text-warm-gray-600">Puerto Rico calendar days. The first and last day may be partial.</p><details className="mt-4" open={report.days === 7}><summary className="cursor-pointer text-sm underline underline-offset-4">View daily totals</summary><div className="mt-4 overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr>{["Date", "Impressions", "Brief opens", "Apply clicks", "Emails sent"].map(label => <th key={label} scope="col" className="p-2">{label}</th>)}</tr></thead><tbody>{report.daily.map(day => <tr key={day.day}><th scope="row" className="whitespace-nowrap p-2 font-normal">{day.day}</th><td className="p-2 tabular-nums">{day.impressions}</td><td className="p-2 tabular-nums">{day.briefs}</td><td className="p-2 tabular-nums">{day.clicks}</td><td className="p-2 tabular-nums">{day.sent}</td></tr>)}</tbody></table></div></details></section>
      <div className="grid gap-4 sm:grid-cols-2">{([["Referral sources", report.sources], ["Device groups", report.devices]] as const).map(([label, rows]) => <section key={label} className={panel}><h2 className="text-2xl">{label}</h2><p className="mt-2 text-xs text-warm-gray-600">Sessions that interacted with {selected ? "this listing" : "your listings"}</p>{rows.length ? <ul className="mt-4 space-y-3">{rows.map(row => <li key={row.label} className="flex justify-between gap-4 text-sm"><span>{row.label}</span><span className="tabular-nums">{number(row.sessions)}</span></li>)}</ul> : <p className="mt-4 text-sm text-warm-gray-600">No consented browser interactions recorded.</p>}</section>)}</div>
      <p className="text-xs leading-5 text-warm-gray-600">Metrics show consented activity for your own postings. Sessions are anonymous browser sessions, not individual people. Impressions count once per listing and session in the selected window; daily counts can count a returning session on multiple days. Brief opens and clicks can repeat. An external apply click measures intent; completion on another website is unknown. Email sends mean provider acceptance, not inbox delivery or a hire. Listings without email quick apply will have no email sends. Activity is retained for 90 days.</p>
    </>}
  </div>;
}
