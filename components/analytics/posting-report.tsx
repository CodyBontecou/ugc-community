import Link from "next/link";
import { Check, ChevronLeft, CircleX, Eye, Plus } from "lucide-react";
import type { PostingConversions } from "@/lib/analytics/conversions";
import { phoneShare, type PostingMetrics, type PostingReport, type PostingRow } from "@/lib/analytics/postings";
import { APPLICANT_STATUS_LABELS } from "@/lib/job-board/applicant-inbox-terms";
import { BarRows, bestDay, DayBars, sourceLabel, Trend } from "./report-parts";
import { canFeature, closesLabel, featurePhase, featuredFrom, listingPhase, type ListingFacts } from "@/lib/job-board/listing-state";
import { ListingPills } from "@/components/job-board/listing-status";
import { ListingActions } from "@/components/job-board/listing-actions";
import { ListingOfferCard, OfferStrip } from "@/components/job-board/listing-offer";
import { featuredComparison, featuredOfferPath, OFFER_MIN_VIEWS, offerReason, type ListingOffer } from "@/lib/job-board/listing-offer-terms";
import { priceLabel } from "@/lib/job-board/featured-terms";
import { UPGRADES, UPGRADE_KINDS } from "@/lib/job-board/upgrade-terms";

const card = "rounded-[12px] border border-field-line bg-surface";
const secondary = "inline-flex h-10 items-center justify-center gap-2 rounded-[8px] border border-field-line bg-surface px-3.5 text-sm font-medium text-warm-gray-900 hover:bg-peach-100";
const primary = "primary-action inline-flex h-11 items-center justify-center gap-2 rounded-[8px] px-[18px] text-[15px] font-semibold";
const accentLink = "text-warm-gray-900 underline underline-offset-[3px]";
const number = (n: number) => new Intl.NumberFormat("en-US").format(n);
const day = (value: string) => new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(value.length === 10 ? `${value}T12:00:00Z` : value));
const percent = (value: number | null) => value === null ? "—" : `${value.toLocaleString("en-US", { maximumFractionDigits: 1 })}%`;
const facts = (job: PostingRow): ListingFacts => ({ status: job.status, closingAt: job.closingAt, featuredPaidAt: job.featuredPaidAt, featuredUntil: job.featuredUntil, featuredRefundedAt: job.featuredRefundedAt });
const changeQuestions = (json?: string | null): { field: string; message: string }[] => { try { const value = JSON.parse(json || "[]"); return Array.isArray(value) ? value : []; } catch { return []; } };
const silent = (m: PostingMetrics) => !m.impressions && !m.briefs && !m.clicks && !m.sent && !m.sentToSite && !m.applications && !m.saves;

/** Where the brand's changes to a live listing stand: waiting, waiting on the brand, or turned down. */
function EditState({ job }: { job: PostingRow }) {
  const questions = job.editStatus === "needs_changes" ? changeQuestions(job.editQuestions) : [];
  if (!["pending_review", "needs_changes", "rejected"].includes(job.editStatus || "")) return null;
  return <section aria-label="Your changes" data-testid="edit-state" className="mb-6 rounded-[12px] border border-field-line bg-surface px-5 py-4 text-sm text-warm-gray-600">
    <p className="font-medium text-warm-gray-900">{job.editStatus === "pending_review" ? "Your changes are in review" : job.editStatus === "needs_changes" ? "We have a question about your changes" : "Your last changes weren’t approved"}</p>
    {questions.length > 0 && <ul className="my-2 list-disc space-y-1.5 pl-5 text-warm-gray-900">{questions.map((question, index) => <li key={index}>{question.field !== "general" && <span className="font-medium">{question.field}: </span>}{question.message}</li>)}</ul>}
    {job.editStatus === "rejected" && job.editRejectionReason && <p className="my-2 whitespace-pre-line border-l-2 border-warm-gray-200 pl-3 text-warm-gray-900">{job.editRejectionReason}</p>}
    <p>{job.editStatus === "rejected" ? "The listing is still live as it was." : "The listing stays live as it was until we approve them."}</p>
  </section>;
}

function Change({ now, before, days }: { now: number; before: number; days: number }) {
  if (!before) return <span className="block text-xs leading-snug text-warm-gray-600">{now ? `New: nothing in the prior ${days} days` : "No change"}</span>;
  const change = Math.round((now - before) / before * 100);
  if (!change) return <span className="block text-xs leading-snug text-warm-gray-600">No change vs prior {days} days</span>;
  return <span className={`block font-mono text-xs leading-snug ${change > 0 ? "text-[#0F6B33] dark:text-[#8FE0B5]" : "text-[#C4262F] dark:text-[#FF8A8F]"}`}>
    <span aria-hidden="true">{change > 0 ? "▲" : "▼"} </span><span className="sr-only">{change > 0 ? "Up" : "Down"} </span>{Math.abs(change)}% vs prior {days} days
  </span>;
}

function Period({ report, href }: { report: PostingReport; href: (days: number) => string }) {
  return <nav aria-label="Period" className="flex overflow-hidden rounded-[8px] border border-field-line bg-surface">
    {[7, 30, 90].map(days => <Link key={days} href={href(days)} aria-current={report.days === days ? "page" : undefined}
      className={`inline-flex h-10 items-center px-3.5 text-sm font-medium ${report.days === days ? "bg-ink text-on-ink" : "text-warm-gray-700 hover:bg-peach-100"}`}>{days} days</Link>)}
  </nav>;
}

function Note({ tone, children }: { tone: "paid" | "cancelled"; children: React.ReactNode }) {
  return <aside role="status" className={`mb-6 flex items-start gap-3 rounded-[12px] border px-[18px] py-3.5 text-sm ${tone === "paid" ? "border-butter bg-butter-soft" : "border-field-line bg-surface"}`}>
    {tone === "paid" ? <Check size={18} aria-hidden="true" className="mt-px shrink-0 text-warm-gray-900" /> : <CircleX size={18} aria-hidden="true" className="mt-px shrink-0 text-warm-gray-600" />}
    <span>{children}</span>
  </aside>;
}

/** Daily impressions as a soft area, applications as bars, on one shared scale per series. */
function DailyChart({ daily }: { daily: PostingReport["daily"] }) {
  const w = 640, h = 220, base = 200, top = 20, n = Math.max(1, daily.length - 1);
  const maxViews = Math.max(1, ...daily.map(d => d.impressions)), maxSent = Math.max(1, ...daily.map(d => d.applications));
  const x = (i: number) => Math.round(i / n * w);
  const line = daily.map((d, i) => `${i ? "L" : "M"}${x(i)} ${Math.round(base - (base - top) * d.impressions / maxViews)}`).join(" ");
  const bar = Math.max(3, Math.min(10, w / daily.length * 0.5));
  const peak = daily.reduce((best, d) => d.impressions > best.impressions ? d : best, daily[0] || { day: "", impressions: 0 });
  const label = `Daily impressions and applications, ${daily.length} days. ${peak?.impressions ? `Most impressions on ${day(peak.day)}: ${number(peak.impressions)}.` : "No impressions recorded."} ${number(daily.reduce((sum, d) => sum + d.applications, 0))} applications in total.`;
  return <>
    <svg role="img" aria-label={label} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="block h-[220px] w-full">
      <g className="stroke-warm-gray-100 dark:stroke-[#262626]" strokeWidth="1"><path d={`M0 ${top + 20}H${w}M0 100H${w}M0 160H${w}`} /></g>
      {daily.length > 1 && <><path d={`${line} L${w} ${base} L0 ${base} Z`} className="fill-warm-gray-100 dark:fill-[#1F1F1F]" />
        <path d={line} fill="none" className="stroke-warm-gray-300 dark:stroke-[#525252]" strokeWidth="2" vectorEffect="non-scaling-stroke" /></>}
      <g className="fill-ink">{daily.map((d, i) => d.applications ? <rect key={d.day} x={Math.min(w - bar, Math.max(0, x(i) - bar / 2))} y={base - Math.max(4, 60 * d.applications / maxSent)} width={bar} height={Math.max(4, 60 * d.applications / maxSent)} /> : null)}</g>
    </svg>
    <p className="mt-1.5 flex justify-between font-mono text-xs text-warm-gray-600"><span>{daily[0] && day(daily[0].day)}</span>{daily.length > 2 && <span>{day(daily[Math.floor(daily.length / 2)].day)}</span>}<span>{daily.at(-1) && `${day(daily.at(-1)!.day)} (partial)`}</span></p>
  </>;
}

function Funnel({ conversions }: { conversions: PostingConversions }) {
  const rows = [["Open the brief", conversions.briefRate, "bg-warm-gray-300"], ["Click apply", conversions.applyRate, "bg-warm-gray-500"], ["Send an email application", conversions.emailRate, "bg-ink"]] as const;
  const scale = Math.max(25, ...rows.map(([, value]) => value || 0));
  return <>
    <ul className="flex flex-col gap-3.5 text-sm">{rows.map(([label, value, tone]) => <li key={label}>
      <span className="flex justify-between gap-3"><span>{label}</span><span className="font-mono">{percent(value)}</span></span>
      <span aria-hidden="true" className="mt-1.5 block h-2 rounded-[4px] bg-warm-gray-100 dark:bg-[#262626]"><span className={`block h-2 rounded-[4px] ${tone}`} style={{ width: `${Math.min(100, (value || 0) / scale * 100)}%` }} /></span>
    </li>)}</ul>
    <p className="mt-4 text-xs text-warm-gray-600">{conversions.impressions ? <>Bars scaled to <span className="font-mono">{Math.round(scale)}%</span>. From <span className="font-mono">{number(conversions.impressions)}</span> sessions that saw a listing.</> : "No measured views yet."} Each rate counts actions after a view of the same listing in the same session.</p>
  </>;
}

function Sources({ rows, title, hint }: { rows: { label: string; sessions: number }[]; title: string; hint: string }) {
  const max = Math.max(1, ...rows.map(row => row.sessions));
  return <section className={`${card} px-[22px] py-5`}>
    <h2 className="mb-0.5 text-[17px]">{title}</h2><p className="mb-3.5 text-xs text-warm-gray-600">{hint}</p>
    {rows.length ? <ul className="flex flex-col gap-2.5 text-sm">{rows.slice(0, 8).map((row, index) => <li key={row.label} className="grid grid-cols-[minmax(0,120px)_1fr_56px] items-center gap-2.5">
      <span className="truncate">{row.label}</span>
      <span aria-hidden="true" className={`h-2 rounded-[4px] ${index ? "bg-warm-gray-300 dark:bg-[#5A3A30]" : "bg-warm-gray-500"}`} style={{ width: `${Math.max(2, row.sessions / max * 100)}%` }} />
      <span className="text-right font-mono">{number(row.sessions)}</span>
    </li>)}</ul> : <p className="text-sm text-warm-gray-600">No consented browser sessions recorded.</p>}
  </section>;
}

function Devices({ rows, hint }: { rows: { label: string; sessions: number }[]; hint?: string }) {
  const total = rows.reduce((sum, row) => sum + row.sessions, 0);
  const tones = ["bg-ink", "bg-warm-gray-300", "bg-warm-gray-300", "bg-warm-gray-100"];
  return <section className={`${card} px-[22px] py-5`}>
    <h2 className="mb-0.5 text-[17px]">Device groups</h2><p className="mb-3.5 text-xs text-warm-gray-600">{hint || (total ? "Sessions by device" : "Sessions by device")}</p>
    {total ? <>
      <div aria-hidden="true" className="mb-3.5 flex h-3 overflow-hidden rounded-[6px]">{rows.map((row, index) => <span key={row.label} className={tones[Math.min(index, 3)]} style={{ width: `${row.sessions / total * 100}%` }} />)}</div>
      <ul className="flex flex-col gap-2 text-sm">{rows.map(row => <li key={row.label} className="flex justify-between gap-3"><span className="capitalize">{row.label}</span><span className="font-mono">{number(row.sessions)} · {Math.round(row.sessions / total * 100)}%</span></li>)}</ul>
    </> : <p className="text-sm text-warm-gray-600">No consented browser sessions recorded.</p>}
  </section>;
}

function DailyTable({ report }: { report: PostingReport }) {
  return <details className={`${card} px-[22px] py-4`} open={report.days === 7}>
    <summary className="min-h-7 cursor-pointer text-[15px] font-semibold">Daily totals table</summary>
    <p className="mt-2.5 text-[13px] text-warm-gray-600">Puerto Rico calendar days. The first and last day may be partial.</p>
    <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[640px] border-collapse text-sm">
      <thead><tr className="text-left text-xs text-warm-gray-500">{["Date", report.jobId ? "Feed views" : "Impressions", "Brief opens", "Apply clicks", report.jobId ? "Went to your site" : "Sent to your site", "Applications", "Saves"].map((label, index) => <th key={label} scope="col" className={`py-2 font-medium ${index ? "text-right" : ""}`}>{label}</th>)}</tr></thead>
      <tbody>{report.daily.map(d => <tr key={d.day} className="border-t border-field-line dark:border-field-line"><th scope="row" className="whitespace-nowrap py-2 text-left font-mono font-normal">{d.day}</th>{[d.impressions, d.briefs, d.clicks, d.sentToSite, d.applications, d.saves].map((value, index) => <td key={index} className="py-2 text-right font-mono">{number(value)}</td>)}</tr>)}</tbody>
    </table></div>
  </details>;
}

function Quiet({ report, featureHref }: { report: PostingReport; featureHref?: string }) {
  const longer = report.days < 90 ? report.days === 7 ? 30 : 90 : null;
  const href = (days: number) => `?${new URLSearchParams({ days: String(days), ...(report.jobId ? { job: report.jobId } : {}) })}`;
  return <aside className="mb-4 rounded-[10px] bg-warm-gray-100 px-4 py-3.5 text-sm text-warm-gray-700">
    No measured activity in the last <span className="font-mono">{report.days}</span> days. Analytics only counts visitors who allow tracking, and earlier traffic can’t be reconstructed.
    {longer && <> <Link href={href(longer)} className={accentLink}>Try {longer} days</Link>{featureHref ? " or " : "."}</>}
    {featureHref && <><a href={featureHref} className={accentLink}>feature it</a>.</>}
  </aside>;
}

const FOOTNOTE = "Metrics show consented activity for your own postings. Sessions are anonymous browser sessions, not people. Impressions count once per listing and session; brief opens and clicks can repeat. An external apply click shows intent; completion on another website is unknown. Applications and saves count every creator who applied through ugc.community or saved the listing, whether or not they allow analytics; an application is a message in your inbox, not a hire. Activity is kept for 90 days. “Sent to your site” counts every click through to your application page, including visitors we don’t otherwise measure, by whole days; those visits arrive tagged utm_source=ugc.community.";

/** `open` opens the offer on a single listing: "boost" from emails (offer=1), "featured" from buttons that quote the Featured price. */
/** `offer`: what the selected live listing can buy. `price`: today's Featured price for the overview, null when there's no place free. */
/** `accountEmail`: the signed-in poster's address, shown in the Feature offer of a link-only listing (where its applications would go). */
export function PostingReportView({ report, featured, upgrade, open, offer = null, price = null, hideStrip = false, accountEmail }: { report: PostingReport; featured?: string; upgrade?: string; open?: "boost" | "featured"; offer?: ListingOffer | null; price?: number | null; hideStrip?: boolean; accountEmail?: string }) {
  const url = (days = report.days, page = 1, job: string | null = report.jobId) => {
    const params = new URLSearchParams({ days: String(days) });
    if (page > 1) params.set("page", String(page));
    if (job) params.set("job", job);
    return `?${params}`;
  };
  const notes = <>
    {featured === "success" && <Note tone="paid">Payment received. Your listing will be featured for its first 14 days after it’s published, and refunded automatically if it isn’t approved. It can take a minute to show here.</Note>}
    {upgrade === "success" && <Note tone="paid">Payment received. Your add-on starts when the listing is published (right away if it already is), and is refunded automatically if it isn’t approved. It can take a minute to show here.</Note>}
    {featured === "boost" && <Note tone="paid">Payment received. Your Boost (featured for 14 days, highlight and auto-bump for 30) starts when the listing is published, right away if it already is. Refunded in full if it isn’t approved. It can take a minute to show here.</Note>}
    {featured === "renewed" && <Note tone="paid">Payment received. Your listing stays featured for 14 more days, starting when the current feature ends (right away if it already ended). It can take a minute to show here.</Note>}
    {featured === "added" && <Note tone="paid">Payment received. Your extra featured spots are live for the next 14 days. It can take a minute to show here.</Note>}
    {(featured === "cancelled" || upgrade === "cancelled") && <Note tone="cancelled">Checkout cancelled. You weren’t charged, and your listing is unchanged.</Note>}
  </>;
  const selected = report.jobId ? report.jobs[0] : null;
  if (selected) return <div className="min-w-0">{notes}<ListingView report={report} job={selected} url={url} open={open} offer={offer} accountEmail={accountEmail} /></div>;
  return <div className="min-w-0">{notes}<Overview report={report} url={url} price={price} hideStrip={hideStrip} /></div>;
}

type Url = (days?: number, page?: number, job?: string | null) => string;

/** The live listing worth featuring first: not featured yet, with the most feed views. Null when none has enough to mention. */
export function listingToFeature(report: PostingReport) {
  const candidates = report.jobs.filter(job => listingPhase(facts(job), report.endsAt) === "live" && canFeature(facts(job), report.endsAt) && job.impressions >= OFFER_MIN_VIEWS);
  return candidates.reduce<PostingRow | null>((top, job) => job.impressions > (top?.impressions ?? 0) ? job : top, null);
}

function Overview({ report, url, price, hideStrip }: { report: PostingReport; url: Url; price: number | null; hideStrip: boolean }) {
  const now = report.endsAt, { current, previous } = report;
  if (!report.totalJobs) return <>
    <h1 className="mb-6 text-[34px] leading-[1.05] tracking-[-0.035em]">Your job postings</h1>
    <section className={`${card} flex flex-wrap items-center gap-5 p-7`}>
      <div aria-hidden="true" className="flex h-[84px] flex-[0_0_120px] items-end gap-1.5 border-b-2 border-field-line px-1">{[30, 55, 80].map(height => <span key={height} className="flex-1 rounded-t-[3px] border border-b-0 border-dashed border-field-line-strong" style={{ height: `${height}%` }} />)}</div>
      <div className="flex-[1_1_240px]"><h2 className="mb-1.5 text-xl">Your first posting starts here</h2><p className="mb-3.5 text-sm text-warm-gray-600">Jobs you submit appear here, including those awaiting review. Post one to start measuring interest.</p><Link href="/post-job" className={primary}>Post a free job</Link></div>
    </section>
  </>;
  const pick = price === null ? null : listingToFeature(report);
  const pill = (job: PostingRow) => pick?.id === job.id && <Link href={featuredOfferPath(job.id)} className="inline-flex min-h-6 items-center rounded-full bg-butter px-2.5 text-xs font-medium text-amber-deep hover:underline">Feature it, {priceLabel(price!)}</Link>;
  const up = previous.applications ? Math.round((current.applications - previous.applications) / previous.applications * 100) : null;
  return <>
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="mb-1.5 text-[34px] leading-[1.05] tracking-[-0.035em]">{current.applications ? <><span className="font-mono tracking-[-0.02em]">{number(current.applications)}</span> {current.applications === 1 ? "application" : "applications"} from <span className="font-mono tracking-[-0.02em]">{number(report.totalJobs)}</span> {report.totalJobs === 1 ? "listing" : "listings"}</> : "Your job postings"}</h1>
        <p className="text-sm text-warm-gray-600">Last <span className="font-mono">{report.days}</span> days{up !== null && up !== 0 ? `, ${up > 0 ? "up" : "down"} ${Math.abs(up)}% on the ${report.days} days before` : ""}. Rolling window ending <span className="font-mono">{new Date(report.endsAt).toLocaleString("en-US", { timeZone: "America/Puerto_Rico", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</span> Puerto Rico time.</p>
      </div>
      <div className="flex flex-wrap items-center gap-2"><Period report={report} href={days => url(days)} /><Link href="/post-job" className={secondary}><Plus size={15} aria-hidden="true" />Post a job</Link></div>
    </div>
    {pick && !hideStrip && <OfferStrip jobId={pick.id} cents={price!}><h2 className="text-[15px] font-medium [overflow-wrap:anywhere]">{pick.title}: {number(pick.impressions)} views{pick.applications ? <>, {number(pick.applications)} {pick.applications === 1 ? "application" : "applications"}</> : null} in the last {report.days} days</h2></OfferStrip>}
    <div className="mb-4 grid grid-cols-[repeat(auto-fit,minmax(170px,1fr))] gap-3">
      {([["Listing impressions", "impressions"], ["Brief opens", "briefs"], ["Apply clicks", "clicks"], ["Sent to your site", "sentToSite"], ["Applications", "applications"], ["Saves", "saves"]] as const).map(([label, metric]) => <section key={metric} className={`${card} px-5 py-[18px] ${metric === "applications" ? "border-ink" : ""}`}>
        <h2 className="text-[13px] font-medium tracking-normal text-warm-gray-600">{label}</h2>
        <p className={`my-1.5 font-mono text-[30px] font-medium tracking-[-0.02em] ${""}`}>{number(current[metric])}</p>
        <Change now={current[metric]} before={previous[metric]} days={report.days} />
      </section>)}
    </div>
    {silent(current) && <Quiet report={report} />}
    <div className="mb-4 flex flex-wrap gap-4">
      <section className={`${card} min-w-0 flex-[999_1_560px] px-[22px] py-5`}>
        <div className="mb-3 flex flex-wrap justify-between gap-3"><h2 className="text-[17px]">Daily impressions and applications</h2>
          <span aria-hidden="true" className="flex gap-3.5 text-xs text-warm-gray-600"><span className="flex items-center gap-1.5"><span className="h-[3px] w-3 bg-warm-gray-300" />Impressions</span><span className="flex items-center gap-1.5"><span className="size-2.5 rounded-[2px] bg-ink" />Applications</span></span></div>
        <DailyChart daily={report.daily} />
      </section>
      <section className={`${card} flex-[1_1_320px] px-[22px] py-5`}>
        <h2 className="mb-1 text-[17px]">How views lead to applications</h2>
        <p className="mb-4 text-[13px] text-warm-gray-600">Share of sessions that saw a listing and went on to…</p>
        <Funnel conversions={report.conversions} />
      </section>
    </div>
    <section aria-labelledby="listings-heading" className={`${card} mb-4 overflow-hidden`}>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-field-line px-[22px] py-2">
        <h2 id="listings-heading" className="text-[17px]">Your listings <span className="font-mono font-normal text-warm-gray-500">{number(report.totalJobs)}</span></h2>
        <a href={`/api/analytics/postings${url()}`} download="ugc-posting-analytics.json" className="inline-flex min-h-11 items-center text-sm text-warm-gray-700 underline-offset-4 hover:underline">Download (JSON)</a>
      </div>
      {/* Phones get a stacked list: a wide table would hide every number off-screen. */}
      <ul className="sm:hidden">{report.jobs.map(job => {
        const pending = ["review", "changes", "rejected"].includes(listingPhase(facts(job), now));
        return <li key={job.id} className="border-t border-field-line px-[18px] py-3.5 first:border-t-0 [overflow-wrap:anywhere] dark:border-field-line">
          <Link href={url(report.days, 1, job.id)} className="font-medium text-warm-gray-900 underline decoration-field-line-strong underline-offset-4">{job.title}</Link>
          <span className="mt-1.5 flex flex-wrap items-center gap-2"><ListingPills job={facts(job)} now={now} compact />{pill(job)}</span>
          <span className={`mt-1.5 block text-[13px] text-warm-gray-600 ${pending ? "" : "font-mono"}`}>{pending ? "Not live, nothing measured" : `${number(job.impressions)} views · ${number(job.clicks)} clicks · ${number(job.sentToSite)} to your site · ${number(job.applications)} applied`}</span>
          <ApplicantsLink job={job} className="mt-1.5" />
        </li>;
      })}</ul>
      <div className="overflow-x-auto max-sm:hidden"><table className="w-full min-w-[820px] border-collapse text-sm">
        <caption className="sr-only">Your listings with activity in the last {report.days} days</caption>
        <thead><tr className="text-xs text-warm-gray-500">
          <th scope="col" className="px-[22px] py-2.5 text-left font-medium">Listing</th>
          {["Impressions", "Brief opens", "Apply clicks", "Sent to your site", "Applications"].map(label => <th key={label} scope="col" className="px-3 py-2.5 text-right font-medium">{label}</th>)}
          <th scope="col" className="py-2.5 pl-3 pr-[22px] text-right font-medium">View → sent</th>
        </tr></thead>
        <tbody>{report.jobs.map(job => {
          const pending = ["review", "changes", "rejected"].includes(listingPhase(facts(job), now));
          const cell = (value: string) => <td className={`px-3 py-3.5 text-right font-mono ${pending ? "text-[#857A70]" : ""}`}>{pending ? "—" : value}</td>;
          return <tr key={job.id} className="border-t border-field-line hover:bg-warm-white dark:border-field-line">
            <td className="px-[22px] py-3 [overflow-wrap:anywhere]">
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1"><Link href={url(report.days, 1, job.id)} className="font-medium text-warm-gray-900 underline decoration-field-line-strong underline-offset-4 hover:decoration-warm-gray-700">{job.title}</Link><ListingPills job={facts(job)} now={now} compact />{pill(job)}</span>
              <span className="block text-[13px] text-warm-gray-500">{job.company}</span>
              <ApplicantsLink job={job} />
            </td>
            {cell(number(job.impressions))}{cell(number(job.briefs))}{cell(number(job.clicks))}{cell(number(job.sentToSite))}{cell(number(job.applications))}
            <td className={`py-3.5 pl-3 pr-[22px] text-right font-mono ${pending ? "text-[#857A70]" : ""}`}>{pending ? "—" : percent(job.conversions.emailRate)}</td>
          </tr>;
        })}</tbody>
      </table></div>
      {report.totalJobs > report.pageSize && <nav aria-label="Your listings pages" className="flex items-center justify-between gap-4 border-t border-field-line bg-warm-white px-[22px] py-2 text-sm">
        {report.page > 1 ? <Link href={url(report.days, report.page - 1)} className="inline-flex min-h-11 items-center underline underline-offset-4">Previous</Link> : <span />}
        <span className="font-mono text-warm-gray-600">{report.page} / {Math.ceil(report.totalJobs / report.pageSize)}</span>
        {report.page * report.pageSize < report.totalJobs ? <Link href={url(report.days, report.page + 1)} className="inline-flex min-h-11 items-center underline underline-offset-4">Next</Link> : <span />}
      </nav>}
    </section>
    <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,360px),1fr))] gap-4">
      <Sources title="Referral sources" hint="Sessions that interacted with your listings" rows={report.sources} />
      <Devices rows={report.devices} hint="Sessions that interacted with your listings" />
    </div>
    <div className="mt-4"><DailyTable report={report} /></div>
    <p className="mt-5 text-xs leading-relaxed text-warm-gray-600">{FOOTNOTE}</p>
  </>;
}

const applicantsHref = (jobId: string) => `/dashboard/postings/${encodeURIComponent(jobId)}/applicants`;
/** Every sent quick-apply application, whatever the period, with the ones not sorted yet. Nothing when there are none. */
function ApplicantsLink({ job, className = "" }: { job: PostingRow; className?: string }) {
  if (!job.applicantsTotal) return null;
  return <Link href={applicantsHref(job.id)} data-testid={`applicants-link-${job.id}`} className={`inline-flex min-h-8 items-center text-[13px] font-medium text-warm-gray-900 underline decoration-field-line-strong underline-offset-4 hover:decoration-warm-gray-700 ${className}`}>
    Applicants ({number(job.applicantsTotal)}){job.applicantsNew ? <span className="ml-1.5 font-normal text-warm-gray-600">· {number(job.applicantsNew)} new</span> : null}
  </Link>;
}

function statusLine(job: PostingRow, now: string) {
  const phase = listingPhase(facts(job), now), sent = <><span className="font-mono">{number(job.applications)}</span> {job.applications === 1 ? "application" : "applications"}</>;
  switch (phase) {
    case "review": return <>Submitted <span className="font-mono">{day(job.createdAt)}</span>. It goes live once it passes our daily review. Creators can’t see it yet.</>;
    case "changes": return <>We need a few changes before this can be published. It stays off the board until you update it{job.changesExpiresAt && <> (by <span className="font-mono">{day(job.changesExpiresAt)}</span>)</>}.</>;
    case "live": return <>Closes <span className="font-mono">{day(job.closingAt!)}</span>.</>;
    case "closing": return <>{closesLabel(job.closingAt!, now)}. Need more time? Extend the closing date.</>;
    case "closed": return !job.publishedAt ? <>Closed before it went live, so creators never saw it. You can post it again.</> : <>Closed{job.closingAt && <> <span className="font-mono">{day(job.closingAt)}</span></>}. It no longer shows in the feed. {sent} in this period.</>;
    case "rejected": return <>It didn’t pass review, so it isn’t in the feed. Listings must state pay, deliverables, eligibility, usage rights and a closing date.</>;
    default: return <>We couldn’t load this listing’s status. Your listing is still saved.</>;
  }
}

function featureLine(job: PostingRow, now: string) {
  switch (featurePhase(facts(job), now)) {
    case "pending": return "Featuring is paid. The 14 days start when it’s published.";
    case "active": return <>Pinned to the top of the feed until <span className="font-mono">{day(job.featuredUntil!)}</span>.{job.extraSpots ? ` Plus ${job.extraSpots} extra ${job.extraSpots === 1 ? "spot" : "spots"} bought earlier.` : ""}</>;
    case "ended": return "Featuring ended. It’s still in the feed, in date order.";
    case "refunded": return job.status === "rejected" ? "It wasn’t approved, so the featuring payment went back to your card." : "The featuring payment went back to your card.";
    default: return null;
  }
}

/** Feed to application, one step per column. Rates count sessions that saw it in the feed and then acted; the last step counts everyone. */
function Steps({ report, job }: { report: PostingReport; job: PostingRow }) {
  const m = report.current, { briefRate, applyRate } = report.conversions;
  const wentLive = job.publishedAt && job.publishedAt >= report.startsAt ? `Went live ${day(job.publishedAt)}` : null;
  const last = job.ownSite ? m.sentToSite : m.applications;
  const rate = (value: number | null) => value === null ? "No feed views yet" : `${percent(value)} of feed viewers`;
  const steps: { label: string; value: number; sub: React.ReactNode; bar: number }[] = [
    { label: "Saw it in the feed", value: m.impressions, bar: m.impressions ? 100 : 0, sub: wentLive ?? <Trend now={m.impressions} before={report.previous.impressions} days={report.days} /> },
    { label: "Opened the brief", value: m.briefs, bar: briefRate ?? 0, sub: rate(briefRate) },
    { label: "Clicked apply", value: m.clicks, bar: applyRate ?? 0, sub: rate(applyRate) },
    { label: job.ownSite ? "Went to your site" : "Applied", value: last, bar: m.impressions ? last / m.impressions * 100 : 0, sub: job.ownSite ? "Counts every visitor" : "Counts every creator" },
  ];
  return <section aria-label="From view to application" data-testid="listing-steps" className={`${card} grid overflow-hidden md:grid-cols-4 lg:col-span-2`}>{steps.map((step, index) =>
    <div key={step.label} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 border-field-line px-[18px] py-4 md:block md:px-[22px] md:py-5 [&:not(:first-child)]:border-t md:[&:not(:first-child)]:border-l md:[&:not(:first-child)]:border-t-0">
      <h2 className="text-[13px] font-medium tracking-normal text-warm-gray-600">{step.label}</h2>
      <p className="font-mono text-[22px] font-medium leading-[1.3] tracking-[-0.02em] md:my-1.5 md:text-[30px]">{number(step.value)}</p>
      <div className="col-span-2 font-mono text-xs text-warm-gray-600">{step.sub}</div>
      <span aria-hidden="true" className="col-span-2 mt-3 block h-2 overflow-hidden rounded-[4px] bg-warm-gray-100"><span className={`block h-2 rounded-[4px] ${index === 3 ? "bg-ink" : "bg-warm-gray-400 dark:bg-[#6B6B6B]"}`} style={{ width: `${step.bar ? Math.min(100, Math.max(1.5, step.bar)) : 0}%` }} /></span>
    </div>)}</section>;
}

/** What to do with the people who applied, or where to find them when they apply on the brand's own site. Comes first on phones when someone applied. */
function Applicants({ report, job, live }: { report: PostingReport; job: PostingRow; live: boolean }) {
  const counts = report.applicants ?? { new: 0, shortlisted: 0, not_a_fit: 0, hired: 0 };
  const total = Object.values(counts).reduce((sum, n) => sum + n, 0), people = (n: number) => `${number(n)} ${n === 1 ? "applicant" : "applicants"}`;
  const toSite = !job.ownSite && report.current.sentToSite ? <p className="mt-3 text-xs text-warm-gray-600">Your own site also got <span className="font-mono">{number(report.current.sentToSite)}</span> {report.current.sentToSite === 1 ? "visit" : "visits"} from this listing in this period.</p> : null;
  if (total) return <section aria-label="Applicants" data-testid="listing-applicants" className={`${card} order-first min-w-0 px-[22px] py-5 lg:order-none`}>
    <h2 className="mb-0.5 text-[17px]">{counts.new ? `${people(counts.new)} to sort` : `${people(total)}, all sorted`}</h2><p className="mb-2.5 text-xs text-warm-gray-600">All quick applications to this listing</p>
    <dl className="text-sm">{(["new", "shortlisted", "not_a_fit", "hired"] as const).map(status => <div key={status} className="flex justify-between gap-3 border-field-line py-2 [&:not(:first-child)]:border-t"><dt>{APPLICANT_STATUS_LABELS[status]}</dt><dd className="font-mono">{number(counts[status])}</dd></div>)}</dl>
    <Link href={applicantsHref(job.id)} data-testid="see-applicants" className={`${counts.new ? primary : secondary} mt-3.5`}>See applicants</Link>
    <p className="mt-3.5 flex gap-2 text-xs leading-normal text-warm-gray-600"><Eye size={16} aria-hidden="true" className="mt-px shrink-0" />Creators see when you open their application, not how you sort it.</p>
    {toSite}
  </section>;
  if (!job.ownSite) return <section aria-label="Applicants" data-testid="listing-applicants" className={`${card} min-w-0 px-[22px] py-5`}>
    <h2 className="mb-1.5 text-[17px]">No applicants yet</h2><p className="text-[13px] text-warm-gray-600">{live ? "When a creator applies, we email you and you can sort them here." : "Nobody applied through ugc.community."}</p>{toSite}
  </section>;
  return <section aria-label="Applicants" data-testid="listing-own-site" className={`${card} min-w-0 px-[22px] py-5`}>
    <h2 className="mb-1.5 text-[17px]">Applications happen on your site</h2>
    <p className="mb-3 text-[13px] text-warm-gray-600">We can’t see who finishes there. In your own analytics, look for visits tagged:</p>
    <p className="rounded-[8px] border border-field-line bg-warm-white px-3 py-2.5 font-mono text-xs">utm_source=ugc.community</p>
    {live && <><p className="mb-3.5 mt-5 text-[13px] text-warm-gray-600">Want to see and sort applicants here? Let creators apply with their profile.</p>
      <Link href={`/post-job?edit=${encodeURIComponent(job.id)}`} className={secondary}>Turn on quick apply</Link></>}
  </section>;
}

/** This listing next to the account's others. Brands with nothing to compare still see saves and the phone share. */
function Usual({ report }: { report: PostingReport }) {
  const usual = report.usual, sessions = report.devices.reduce((sum, row) => sum + row.sessions, 0);
  const share = (value: number | null) => value === null ? "—" : `${value}%`;
  const rows = [
    ...(usual ? [["Open the brief", percent(report.conversions.briefRate), percent(usual.briefRate)], ["Click apply", percent(report.conversions.applyRate), percent(usual.applyRate)]] : []),
    ["Saved by creators", number(report.current.saves), usual ? usual.saves.toLocaleString("en-US") : ""],
    ["On a phone", share(phoneShare(report.devices.find(row => row.label === "mobile")?.sessions, sessions)), usual ? share(usual.phoneRate) : ""],
  ];
  return <section data-testid="listing-usual" className={`${card} min-w-0 px-[22px] py-5`}>
    <h2 className="mb-2 text-[17px]">{usual ? "Against your other listings" : "Saves and phones"}</h2>
    <table className="w-full border-collapse text-sm">
      <thead className={usual ? "" : "sr-only"}><tr className="text-xs text-warm-gray-600"><th scope="col" className="py-2 text-left font-normal"><span className="sr-only">Measure</span></th><th scope="col" className="py-2 text-right font-normal">This one</th>{usual && <th scope="col" className="py-2 text-right font-normal">Your usual</th>}</tr></thead>
      <tbody>{rows.map(([label, mine, others]) => <tr key={label} className="border-t border-field-line"><th scope="row" className="py-3 text-left font-normal">{label}</th><td className="py-3 text-right font-mono font-medium">{mine}</td>{usual && <td className="py-3 text-right font-mono text-warm-gray-600">{others}</td>}</tr>)}</tbody>
    </table>
  </section>;
}

function ListingView({ report, job, url, open, offer, accountEmail }: { report: PostingReport; job: PostingRow; url: Url; open?: "boost" | "featured"; offer: ListingOffer | null; accountEmail?: string }) {
  const now = report.endsAt, phase = listingPhase(facts(job), now), m: PostingMetrics = report.current;
  const from = featuredFrom(facts(job)), until = job.featuredUntil?.slice(0, 10), start = from?.slice(0, 10);
  const featuredDay = (d: string) => Boolean(start && until && d >= start && d <= until);
  const daily = report.daily.map(d => ({ day: d.day, value: d.impressions })), best = bestDay(daily), featuredShown = daily.some(d => featuredDay(d.day));
  const feature = featureLine(job, now);
  const neverLive = phase === "closed" && !job.publishedAt;
  const measured = phase !== "review" && phase !== "changes" && phase !== "rejected" && !neverLive;
  return <>
    <Link href={url(report.days, 1, null)} className="-ml-1 inline-flex min-h-11 items-center gap-1.5 text-sm text-warm-gray-600 hover:text-warm-gray-900"><ChevronLeft size={16} aria-hidden="true" />All your postings</Link>
    <div className="mb-6 mt-2 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <div className="mb-2.5"><ListingPills job={facts(job)} now={now} /></div>
        <h1 className="mb-1.5 break-words text-[34px] leading-[1.05] tracking-[-0.035em]">{job.title}</h1>
        <p className="max-w-[640px] text-sm text-warm-gray-600">{statusLine(job, now)}{feature && <> {feature}</>}</p>
      </div>
      {measured && <Period report={report} href={days => url(days)} />}
    </div>
    <div id="listing-actions" className="mb-6 scroll-mt-24"><ListingActions job={{ ...facts(job), id: job.id, title: job.title, editStatus: job.editStatus, inboxOffer: job.linkOnly && accountEmail ? accountEmail : null }} now={now} openOffer={Boolean(open)} /><Upgrades job={job} now={now} /></div>
    {["live", "closing"].includes(phase) && <EditState job={job} />}

    {phase === "changes" ? <section className={`${card} p-7`}>
      <h2 className="mb-1.5 text-xl">Questions about your listing</h2>
      <ul className="mb-3 list-disc space-y-1.5 pl-5 text-sm text-warm-gray-900">{changeQuestions(job.changesQuestions).map((question, index) => <li key={index}>{question.field !== "general" && <span className="font-medium">{question.field}: </span>}{question.message}</li>)}</ul>
      <p className="text-sm text-warm-gray-600">Update the listing and it goes back to review. Nothing is measured while it’s off the board.</p>
    </section> : phase === "review" ? <section className={`${card} p-7`}>
      <h2 className="mb-1.5 text-xl">No views yet: it isn’t live</h2>
      <p className="text-sm text-warm-gray-600">“{job.title}” is waiting for our daily review. Creators can’t see it until it’s approved, so there’s nothing to measure yet.</p>
    </section> : neverLive ? <section className={`${card} p-7`}>
      <h2 className="mb-1.5 text-xl">Nothing to measure</h2>
      <p className="text-sm text-warm-gray-600">It never reached the feed. Post it again to start over, and it goes back through review.</p>
    </section> : phase === "rejected" ? <section className={`${card} border-[#F5C2C4] p-7 dark:border-[#5A2A2D]`}>
      <h2 className="mb-1.5 text-xl">Nothing to measure</h2>
      {job.rejectionReason && <><p className="mb-1.5 text-sm font-medium text-warm-gray-900">From our reviewer:</p>
        <p className="mb-3 whitespace-pre-line border-l-2 border-warm-gray-200 pl-3 text-sm text-warm-gray-900">{job.rejectionReason}</p></>}
      <p className="text-sm text-warm-gray-600">It never reached the feed. Edit and resubmit it to start over, and it goes back through review.</p>
    </section> : <>
      {silent(m) && <Quiet report={report} featureHref={offer && !offer.running && !offer.full ? "#feature-offer" : undefined} />}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(300px,400px)]">
        <Steps report={report} job={job} />
        <section className={`${card} min-w-0 px-[22px] py-5`}>
          <div className="mb-[18px] flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1"><h2 className="text-[17px]">Feed views per day</h2>
            {featuredShown ? <p className="text-[13px] text-warm-gray-600">Highlighted: featured days</p> : best && <p className="text-[13px] text-warm-gray-600">Best day: {day(best.day)}, {number(best.value)} {best.value === 1 ? "view" : "views"}</p>}</div>
          <DayBars daily={daily} strong={featuredShown ? featuredDay : undefined} label={`Feed views per day over the last ${report.days} days.${best ? ` Most on ${day(best.day)}: ${number(best.value)}.` : ""}${featuredShown ? ` Featured from ${day(start!)}.` : ""}`} />
        </section>
        <Applicants report={report} job={job} live={["live", "closing"].includes(phase)} />
      </div>
      {offer && <div className="mt-4"><ListingOfferCard offer={offer} now={now} days={report.days} open={open} reason={offerReason(report.daily)} comparison={featuredComparison(report.daily, job)} /></div>}
      <div className="my-4 grid gap-4 lg:grid-cols-2">
        <section className={`${card} min-w-0 px-[22px] py-5`}>
          <h2 className="mb-0.5 text-[17px]">Where viewers came from</h2><p className="mb-4 text-xs text-warm-gray-600">Visits that saw or opened this listing</p>
          {report.sources.length ? <BarRows rows={report.sources.slice(0, 7).map(row => ({ label: sourceLabel(row.label), value: row.sessions }))} /> : <p className="text-sm text-warm-gray-600">No measured visits yet.</p>}
        </section>
        <Usual report={report} />
      </div>
      <DailyTable report={report} />
      <p className="mt-5 text-xs leading-relaxed text-warm-gray-600">Views, opens and clicks count visitors who allow analytics, so the real numbers are higher. Percentages count visitors who saw it in the feed first; the totals also include people who came from a link. {job.ownSite ? "“Went to your site” and saves count everyone, so it can be higher than apply clicks." : "Applications and saves count everyone."} Activity is kept for 90 days.</p>
    </>}
  </>;
}

/** Shown in place of the report when a listing id doesn't belong to this account (or doesn't exist). */
export function PostingNotFoundCard() {
  return <section className={`${card} max-w-[640px] p-7`}>
    <h1 className="mb-1.5 text-xl">We couldn’t find that listing</h1>
    <p className="mb-3.5 text-sm text-warm-gray-600">You can only see analytics for listings you posted from this account.</p>
    <Link href="/dashboard/postings" className={secondary}>All your postings</Link>
  </section>;
}

export function PostingReportUnavailable() {
  return <section role="alert" className={`${card} max-w-[640px] border-[#F5C2C4] p-7 dark:border-[#5A2A2D]`}>
    <h1 className="mb-1.5 text-xl">Your posting analytics is temporarily unavailable</h1>
    <p className="mb-3.5 text-sm text-warm-gray-600">Please try again shortly. Your submissions are still saved.</p>
    <a href="/dashboard/postings" className={secondary}>Try again</a>
  </section>;
}

/** Highlight and auto-bump for one listing, running or waiting for approval. They're bought inside Boost (feature-button.tsx). */
function Upgrades({ job, now }: { job: PostingRow; now: string }) {
  const pending = (job.pendingUpgrades || "").split(","), until = { highlight: job.highlightUntil, bump: job.bumpUntil };
  const states = UPGRADE_KINDS.map(kind => {
    const name = UPGRADES[kind].name;
    if (until[kind] && until[kind]! > now) return <span key={kind} className="inline-flex h-7 items-center rounded-full bg-[#FFF4E0] px-2.5 text-xs font-medium text-[#8A4B00] dark:bg-[#2E2410] dark:text-[#FCD34D]">{name} until <span className="ms-1 font-mono">{day(until[kind]!)}</span></span>;
    if (pending.includes(kind)) return <span key={kind} className="inline-flex h-7 items-center rounded-full bg-[#FFF4E0] px-2.5 text-xs font-medium text-[#8A4B00] dark:bg-[#2E2410] dark:text-[#FCD34D]">{name} once approved</span>;
    return null;
  }).filter(Boolean);
  return states.length ? <div className="mt-4 flex flex-wrap items-start gap-3 border-t border-field-line pt-4"><span className="w-full text-[13px] font-medium text-warm-gray-600">Add-ons</span>{states}</div> : null;
}
