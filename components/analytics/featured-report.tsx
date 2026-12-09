import Link from "next/link";
import { perListingDay, type FeaturedReport, type GroupStats, type Metrics } from "@/lib/analytics/featured-report";

const card = "rounded-[12px] border border-field-line bg-surface";
const number = (n: number, digits = 0) => n.toLocaleString("en-US", { maximumFractionDigits: digits, minimumFractionDigits: digits });
const money = (cents: number) => `$${(cents / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
const day = (value: string) => new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(value.length === 10 ? `${value}T12:00:00Z` : value));
const rate = (part: number, whole: number) => whole ? `${number(part / whole * 100, 1)}%` : "—";
const METRICS: [keyof Metrics, string][] = [["impressions", "Impressions"], ["briefs", "Brief opens"], ["clicks", "Apply clicks"], ["sentToSite", "Sent to brand site"], ["sent", "Email applications"]];

/** Featured ÷ unfeatured, per listing-day. */
function Lift({ featured, unfeatured, metric }: { featured: GroupStats; unfeatured: GroupStats; metric: keyof Metrics }) {
  const f = perListingDay(featured, metric), u = perListingDay(unfeatured, metric);
  if (!featured.listingDays || !u) return <span className="text-warm-gray-500">—</span>;
  const lift = f / u;
  return <span className={lift >= 1 ? "text-[#0F6B33] dark:text-[#8FE0B5]" : "text-[#C4262F] dark:text-[#FF8A8F]"}>{number(lift, 1)}×</span>;
}

function Compare({ report }: { report: FeaturedReport }) {
  const { featured, unfeatured } = report;
  return <section className={`${card} overflow-x-auto px-[22px] py-5`}>
    <h2 className="mb-0.5 text-[17px]">Featured vs unfeatured, per listing-day</h2>
    <p className="mb-4 text-xs text-warm-gray-600">Each listing live on a day counts once for that day, in the featured group only inside its paid window. <span className="font-mono">{number(featured.listingDays)}</span> featured listing-days ({featured.listings} listings) vs <span className="font-mono">{number(unfeatured.listingDays)}</span> unfeatured ({unfeatured.listings} listings).</p>
    <table className="w-full min-w-[480px] text-sm">
      <thead className="text-left text-xs text-warm-gray-600"><tr><th className="py-2 font-normal">Per listing-day</th><th className="py-2 text-right font-normal">Featured</th><th className="py-2 text-right font-normal">Unfeatured</th><th className="py-2 text-right font-normal">Lift</th></tr></thead>
      <tbody className="font-mono">{METRICS.map(([key, label]) => <tr key={key} className="border-t border-field-line">
        <th className="py-2 text-left font-sans font-normal">{label}</th>
        <td className="py-2 text-right">{number(perListingDay(featured, key), 2)}</td>
        <td className="py-2 text-right">{number(perListingDay(unfeatured, key), 2)}</td>
        <td className="py-2 text-right"><Lift featured={featured} unfeatured={unfeatured} metric={key} /></td>
      </tr>)}
        <tr className="border-t border-field-line"><th className="py-2 text-left font-sans font-normal">Brief opens per impression</th><td className="py-2 text-right">{rate(featured.briefs, featured.impressions)}</td><td className="py-2 text-right">{rate(unfeatured.briefs, unfeatured.impressions)}</td><td /></tr>
      </tbody>
    </table>
  </section>;
}

function Placement({ report }: { report: FeaturedReport }) {
  const row = (via: "feed" | "email", featured: boolean) => report.placement.find(p => p.via === via && p.featured === featured);
  const feedF = row("feed", true), feedU = row("feed", false), mailF = row("email", true), mailU = row("email", false);
  return <section className={`${card} px-[22px] py-5`}>
    <h2 className="mb-0.5 text-[17px]">Where it was seen</h2>
    <p className="mb-4 text-xs text-warm-gray-600">From events that record whether the listing showed as Featured. Feed rank is 1-based across pages. Only events sent since this tracking shipped count.</p>
    {report.placement.length ? <table className="w-full text-sm">
      <thead className="text-left text-xs text-warm-gray-600"><tr><th className="py-2 font-normal" /><th className="py-2 text-right font-normal">Featured</th><th className="py-2 text-right font-normal">Not featured</th></tr></thead>
      <tbody className="font-mono">
        <tr className="border-t border-field-line"><th className="py-2 text-left font-sans font-normal">Feed impressions</th><td className="py-2 text-right">{number(feedF?.impressions || 0)}</td><td className="py-2 text-right">{number(feedU?.impressions || 0)}</td></tr>
        <tr className="border-t border-field-line"><th className="py-2 text-left font-sans font-normal">Average feed rank</th><td className="py-2 text-right">{feedF?.averagePosition ? number(feedF.averagePosition, 1) : "—"}</td><td className="py-2 text-right">{feedU?.averagePosition ? number(feedU.averagePosition, 1) : "—"}</td></tr>
        <tr className="border-t border-field-line"><th className="py-2 text-left font-sans font-normal">Feed row clicks</th><td className="py-2 text-right">{number(feedF?.briefs || 0)} <span className="text-warm-gray-500">({rate(feedF?.briefs || 0, feedF?.impressions || 0)})</span></td><td className="py-2 text-right">{number(feedU?.briefs || 0)} <span className="text-warm-gray-500">({rate(feedU?.briefs || 0, feedU?.impressions || 0)})</span></td></tr>
        <tr className="border-t border-field-line"><th className="py-2 text-left font-sans font-normal">Monday email clicks</th><td className="py-2 text-right">{number(mailF?.briefs || 0)}</td><td className="py-2 text-right">{number(mailU?.briefs || 0)}</td></tr>
      </tbody>
    </table> : <p className="text-sm text-warm-gray-600">No placement data yet.</p>}
  </section>;
}

function Rails({ report }: { report: FeaturedReport }) {
  const label = { side: "Side rails", strip: "Phone strips" } as const;
  return <section className={`${card} overflow-x-auto px-[22px] py-5`}>
    <h2 className="mb-0.5 text-[17px]">Rail cards (retired)</h2>
    <p className="mb-4 text-xs text-warm-gray-600">The rails were removed on 2026-12-09 (feed-first homepage); this is their history. Each card counted once per page view, after a full second at least half on screen in a focused tab. Side rails show from 1024px wide; narrower screens get the scrolling strips.</p>
    {report.rail.length ? <table className="w-full min-w-[480px] text-sm">
      <thead className="text-left text-xs text-warm-gray-600"><tr><th className="py-2 font-normal">Card</th><th className="py-2 font-normal">Where</th><th className="py-2 text-right font-normal">Impressions</th><th className="py-2 text-right font-normal">Sessions</th><th className="py-2 text-right font-normal">Clicks</th></tr></thead>
      <tbody className="font-mono">
        {report.rail.map(row => <tr key={`${row.rail}|${row.jobId}`} className="border-t border-field-line">
          <th className="py-2 text-left font-sans font-normal">{row.jobId ? <Link href={`/jobs/${row.jobId}`} className="underline">{row.company || row.jobId}</Link> : "+ Advertise"}</th>
          <td className="py-2 font-sans">{label[row.rail]}</td>
          <td className="py-2 text-right">{number(row.impressions)}</td><td className="py-2 text-right">{number(row.sessions)}</td>
          <td className="py-2 text-right">{number(row.clicks)} <span className="text-warm-gray-500">({rate(row.clicks, row.impressions)})</span></td>
        </tr>)}
      </tbody>
    </table> : <p className="text-sm text-warm-gray-600">No rail data yet.</p>}
  </section>;
}

function Purchases({ report }: { report: FeaturedReport }) {
  return <section className={`${card} overflow-x-auto px-[22px] py-5`}>
    <h2 className="mb-0.5 text-[17px]">Featured purchases</h2>
    <p className="mb-4 text-xs text-warm-gray-600">Per listing-day in the last {report.days} days, while featured and while not (before publication of the feature, or after it ended).</p>
    {report.purchases.length ? <table className="w-full min-w-[720px] text-sm">
      <thead className="text-left text-xs text-warm-gray-600"><tr><th className="py-2 font-normal">Listing</th><th className="py-2 font-normal">Paid</th><th className="py-2 font-normal">Featured</th><th className="py-2 text-right font-normal">Impr./day</th><th className="py-2 text-right font-normal">Opens/day</th><th className="py-2 text-right font-normal">Clicks</th><th className="py-2 text-right font-normal">Sent to site</th></tr></thead>
      <tbody>{report.purchases.map(p => <tr key={p.id} className="border-t border-field-line align-top">
        <td className="py-2 pr-3"><a href={`/jobs/${p.id}`} className="font-medium underline-offset-4 hover:underline">{p.company}</a><span className="block text-xs text-warm-gray-600">{p.title}</span></td>
        <td className="py-2 pr-3 font-mono text-xs">{money(p.amountCents)}{p.boost && <span className="ms-1.5 rounded-full bg-[#FFF4E0] px-1.5 py-0.5 font-sans text-[11px] font-medium text-[#8A4B00] dark:bg-[#2E2410] dark:text-[#FCD34D]">Boost</span>}<span className="block text-warm-gray-600">{day(p.paidAt)}{p.refundedAt ? " · refunded" : ""}</span></td>
        <td className="py-2 pr-3 font-mono text-xs">{p.featuredFrom && p.featuredUntil ? `${day(p.featuredFrom)} – ${day(p.featuredUntil)}` : p.refundedAt ? "—" : p.status === "pending_review" ? "In review" : "—"}</td>
        <td className="py-2 text-right font-mono text-xs">{number(perListingDay(p.featured, "impressions"), 1)}<span className="block text-warm-gray-600">{p.unfeatured.listingDays ? `vs ${number(perListingDay(p.unfeatured, "impressions"), 1)}` : "no unfeatured days"}</span></td>
        <td className="py-2 text-right font-mono text-xs">{number(perListingDay(p.featured, "briefs"), 1)}<span className="block text-warm-gray-600">{p.unfeatured.listingDays ? `vs ${number(perListingDay(p.unfeatured, "briefs"), 1)}` : ""}</span></td>
        <td className="py-2 text-right font-mono text-xs">{number(p.featured.clicks + p.unfeatured.clicks)}</td>
        <td className="py-2 text-right font-mono text-xs">{number(p.featured.sentToSite + p.unfeatured.sentToSite)}</td>
      </tr>)}</tbody>
    </table> : <p className="text-sm text-warm-gray-600">No featured purchases yet.</p>}
  </section>;
}

/** Impressions per live listing each day: featured (rose) beside unfeatured (grey). */
function Daily({ report }: { report: FeaturedReport }) {
  const values = report.daily.map(d => ({ day: d.day, f: d.featuredLive ? d.featuredImpressions / d.featuredLive : null, u: d.unfeaturedLive ? d.unfeaturedImpressions / d.unfeaturedLive : 0 }));
  const max = Math.max(1, ...values.map(v => Math.max(v.f || 0, v.u)));
  return <section className={`${card} px-[22px] py-5`}>
    <h2 className="mb-0.5 text-[17px]">Impressions per live listing, by day</h2>
    <p className="mb-4 flex flex-wrap gap-x-4 text-xs text-warm-gray-600"><span><span aria-hidden="true" className="mr-1 inline-block size-2 rounded-[2px] bg-ink" />Featured</span><span><span aria-hidden="true" className="mr-1 inline-block size-2 rounded-[2px] bg-warm-gray-300 dark:bg-[#525252]" />Unfeatured</span></p>
    <div role="img" aria-label={`Daily impressions per live listing over ${report.days} days, featured beside unfeatured.`} className="flex h-[160px] items-end gap-[3px] border-b border-field-line">
      {values.map(v => <span key={v.day} title={`${day(v.day)}: featured ${v.f === null ? "none live" : number(v.f, 1)}, unfeatured ${number(v.u, 1)}`} className="flex h-full flex-1 items-end gap-px">
        <span className="flex-1 rounded-t-[2px] bg-ink" style={{ height: `${(v.f || 0) / max * 100}%` }} />
        <span className="flex-1 rounded-t-[2px] bg-warm-gray-300 dark:bg-[#525252]" style={{ height: `${v.u / max * 100}%` }} />
      </span>)}
    </div>
    <p className="mt-1.5 flex justify-between font-mono text-xs text-warm-gray-600"><span>{values[0] && day(values[0].day)}</span><span>{values.at(-1) && `${day(values.at(-1)!.day)} (partial)`}</span></p>
  </section>;
}

export function FeaturedReportView({ report }: { report: FeaturedReport }) {
  const { revenue } = report;
  return <div className="space-y-6">
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div><h2 className="text-2xl">Featured listings</h2><p className="mt-1 text-sm text-warm-gray-600">Revenue, and whether featured listings get more attention than the rest.</p></div>
      <nav aria-label="Period" className="flex overflow-hidden rounded-[8px] border border-field-line bg-surface">
        {[7, 30, 90].map(days => <Link key={days} href={`?days=${days}`} aria-current={report.days === days ? "page" : undefined} className={`inline-flex h-10 items-center px-3.5 text-sm font-medium ${report.days === days ? "bg-ink text-on-ink" : "text-warm-gray-700 hover:bg-peach-100"}`}>{days} days</Link>)}
      </nav>
    </div>
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {[["Net revenue, all time", money(revenue.netCents)], ["Purchases", number(revenue.purchases)], ["Refunded", money(revenue.refundedCents)], ["Featured now", number(revenue.activeNow)]].map(([label, value]) =>
        <div key={label} className={`${card} px-4 py-3`}><dt className="text-xs text-warm-gray-600">{label}</dt><dd className="mt-1 font-mono text-xl">{value}</dd></div>)}
    </dl>
    <Compare report={report} />
    <div className="grid gap-6 lg:grid-cols-2"><Placement report={report} /><Daily report={report} /></div>
    <Rails report={report} />
    <Purchases report={report} />
    <p className="text-xs text-warm-gray-600">First-party analytics only counted most visitors from Dec 5, 2026 (on by default outside the EEA, UK and Switzerland); sent-to-site counts started Dec 6. Few featured listings make the lift noisy: read it as a direction, not a measurement.</p>
  </div>;
}
