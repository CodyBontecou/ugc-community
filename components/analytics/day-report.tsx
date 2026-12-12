import Link from "next/link";
import type { DayReport, DaySession } from "@/lib/analytics/day";
import { Breakdown, Funnel, change, number, panel } from "./analytics-report";

const TZ = "America/Puerto_Rico";
const time = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" });
const longDay = (day: string) => new Date(`${day}T12:00:00.000Z`).toLocaleDateString("en-US", { timeZone: "UTC", weekday: "long", month: "long", day: "numeric", year: "numeric" });
const hourLabel = (hour: number) => `${hour % 12 || 12}${hour < 12 ? "a" : "p"}`;
const navLink = "inline-flex min-h-11 items-center rounded-lg border border-warm-gray-200 bg-surface px-3 text-sm font-semibold hover:bg-warm-gray-100 focus-visible:outline-2 focus-visible:outline-offset-2";
const th = "p-2 font-medium";

function Hourly({ report }: { report: DayReport }) {
  const peak = Math.max(1, ...report.hourly.map(h => h.sessions));
  const busiest = report.hourly.reduce((best, h) => h.sessions > best.sessions ? h : best, report.hourly[0]);
  return <section className={panel}>
    <div className="flex flex-wrap justify-between gap-2"><h3 className="text-xl font-semibold">By hour</h3><p className="text-xs text-warm-gray-500">Sessions active each hour · Puerto Rico time</p></div>
    <div className="mt-6 flex h-40 items-end gap-1" role="img" aria-label={busiest.sessions ? `Sessions by hour. Busiest hour ${hourLabel(busiest.hour)} with ${busiest.sessions} sessions. Exact values are in the hourly table.` : "No sessions this day."}>
      {report.hourly.map(h => <div key={h.hour} title={`${hourLabel(h.hour)}: ${h.pageviews} views, ${h.sessions} sessions, ${h.applyClicks} apply clicks`} className="flex h-full min-w-0 flex-1 items-end"><div className="w-full rounded-sm bg-rose" style={{ height: `${h.sessions / peak * 100}%`, minHeight: h.sessions ? 2 : 0 }} /></div>)}
    </div>
    <div className="mt-2 flex justify-between text-xs text-warm-gray-500"><span>12a</span><span>6a</span><span>12p</span><span>6p</span><span>11p</span></div>
    <details className="mt-4"><summary className="cursor-pointer text-sm underline underline-offset-4">Hourly table</summary><div className="mt-4 overflow-x-auto"><table className="w-full text-left text-sm">
      <thead><tr><th scope="col" className={th}>Hour</th><th scope="col" className={th}>Sessions</th><th scope="col" className={th}>Views</th><th scope="col" className={th}>Apply clicks</th></tr></thead>
      <tbody>{report.hourly.map(h => <tr key={h.hour}><th scope="row" className="p-2 font-normal">{hourLabel(h.hour)}</th><td className="p-2 tabular-nums">{h.sessions}</td><td className="p-2 tabular-nums">{h.pageviews}</td><td className="p-2 tabular-nums">{h.applyClicks}</td></tr>)}</tbody>
    </table></div></details>
  </section>;
}

function Outcomes({ report }: { report: DayReport }) {
  const o = report.outcomes;
  const applications = o.applications.reduce((sum, a) => sum + a.count, 0);
  const subscribers = o.subscribers.reduce((sum, s) => sum + s.count, 0);
  return <section className={panel}>
    <h3 className="text-xl font-semibold">What happened</h3>
    <p className="mt-2 text-sm text-warm-gray-600">From the database, so these count everyone, including visitors who don’t allow analytics.</p>
    <dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-5">{([["New accounts", o.accounts.length], ["Jobs submitted", o.jobs.length], ["Applications", applications], ["Sent to brand sites", report.sentToSite.current], ["List sign-ups", subscribers]] as const).map(([label, value]) =>
      <div key={label}><dt className="text-sm text-warm-gray-600">{label}</dt><dd className="mt-1 text-2xl font-semibold tabular-nums">{number(value)}</dd></div>)}</dl>
    {o.saves > 0 && <p className="mt-3 text-sm text-warm-gray-600">Jobs saved by creators: <span className="tabular-nums">{number(o.saves)}</span></p>}
    <div className="mt-6 grid gap-6 lg:grid-cols-2">
      {o.jobs.length > 0 && <div><h4 className="text-sm font-semibold">Jobs submitted</h4><ul className="mt-2 space-y-1.5 text-sm">{o.jobs.map(job => <li key={job.id} className="flex justify-between gap-3"><Link href={`/jobs/${encodeURIComponent(job.id)}`} className="min-w-0 break-words underline underline-offset-4">{job.title} · {job.company}</Link><span className="shrink-0 text-warm-gray-500">{job.status} · {time(job.createdAt)}</span></li>)}</ul></div>}
      {o.applications.length > 0 && <div><h4 className="text-sm font-semibold">Applications by listing</h4><ul className="mt-2 space-y-1.5 text-sm">{o.applications.map(a => <li key={a.jobId} className="flex justify-between gap-3"><Link href={`/jobs/${encodeURIComponent(a.jobId)}`} className="min-w-0 break-words underline underline-offset-4">{a.title} · {a.company}</Link><span className="shrink-0 tabular-nums">{a.count}</span></li>)}</ul></div>}
      {o.accounts.length > 0 && <div><h4 className="text-sm font-semibold">New accounts</h4><ul className="mt-2 space-y-1.5 text-sm">{o.accounts.map(a => <li key={a.id} className="flex justify-between gap-3"><Link href={`/dashboard/admin/users/${a.id}`} className="min-w-0 break-words underline underline-offset-4">{a.name || "Unnamed"}</Link><span className="shrink-0 text-warm-gray-500">{time(a.createdAt)}</span></li>)}</ul></div>}
      {o.subscribers.length > 0 && <div><h4 className="text-sm font-semibold">List sign-ups</h4><ul className="mt-2 space-y-1.5 text-sm">{o.subscribers.map(s => <li key={`${s.list}:${s.source}`} className="flex justify-between gap-3"><span>{s.list} · {s.source}</span><span className="tabular-nums">{s.count}</span></li>)}</ul></div>}
    </div>
  </section>;
}

function Journey({ session }: { session: DaySession }) {
  const steps = session.steps.slice(0, 14), more = session.steps.length - steps.length;
  return <ol className="flex flex-wrap items-center gap-1 text-xs">{steps.map((step, i) => <li key={i} className="flex items-center gap-1">
    {i > 0 && <span aria-hidden="true" className="text-warm-gray-400">→</span>}
    <span className={step.kind === "page" ? "font-mono text-warm-gray-700" : "rounded bg-warm-gray-100 px-1.5 py-0.5 text-warm-gray-900"}>{step.label}</span>
  </li>)}{more > 0 && <li className="text-warm-gray-500">+{more} more</li>}</ol>;
}

function Sessions({ report, all }: { report: DayReport; all: boolean }) {
  const s = report.sessions;
  return <section className={panel}>
    <div className="flex flex-wrap items-baseline justify-between gap-3">
      <h3 className="text-xl font-semibold">Sessions</h3>
      {(all || s.total > s.engaged) && <Link href={all ? "?" : "?sessions=all"} className="text-sm underline underline-offset-4">{all ? "Show engaged sessions only" : `Show all ${number(s.total)} sessions`}</Link>}
    </div>
    <p className="mt-2 text-sm text-warm-gray-600">{number(s.engaged)} of {number(s.total)} anonymous sessions were engaged. Each row is one browser session in order: the pages it viewed and what it did. Sessions don’t identify people.</p>
    {s.shown.length ? <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[720px] text-left text-sm">
      <thead><tr><th scope="col" className={th}>Start</th><th scope="col" className={th}>Source</th><th scope="col" className={th}>Device</th><th scope="col" className={th}>Active</th><th scope="col" className={th}>Journey</th></tr></thead>
      <tbody>{s.shown.map(session => <tr key={session.id} className="border-t border-warm-gray-200 align-top">
        <th scope="row" className="whitespace-nowrap p-2 font-normal tabular-nums">{time(session.startedAt)}</th>
        <td className="p-2">{session.source}</td><td className="p-2">{session.device}</td>
        <td className="whitespace-nowrap p-2 tabular-nums">{session.seconds}s{session.applied && <span className="ml-1.5 rounded bg-ink px-1.5 py-0.5 text-xs text-on-ink">applied</span>}</td>
        <td className="p-2"><Journey session={session} /></td>
      </tr>)}</tbody>
    </table></div> : <p className="mt-4 text-sm text-warm-gray-500">{s.total ? "No engaged sessions. Show all sessions to see the rest." : "No sessions recorded this day."}</p>}
    {s.truncated && <p className="mt-3 text-xs text-warm-gray-500">Showing the first {s.shown.length}.</p>}
  </section>;
}

export function DayReportView({ report, allSessions }: { report: DayReport; allSessions: boolean }) {
  const { current, previous } = report;
  const metrics = [
    ["Anonymous sessions", current.sessions, previous.sessions], ["Page views", current.pageviews, previous.pageviews],
    ["Engaged sessions", current.engaged, previous.engaged], ["Apply clicks", current.applyClicks, previous.applyClicks],
  ] as const;
  const vs = report.partial ? "vs the same hours the day before" : "vs the day before";
  return <div className="space-y-8">
    <header>
      <Link href="/dashboard/admin/analytics" className="text-sm text-warm-gray-600 underline underline-offset-4">All analytics</Link>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-4">
        <div><h2 className="text-3xl font-semibold">{longDay(report.day)}</h2><p className="mt-1 text-xs text-warm-gray-500">Puerto Rico calendar day{report.partial ? `, so far (until ${time(report.endsAt)})` : ""} · metric changes are {vs}</p></div>
        <nav aria-label="Other days" className="flex gap-2">
          <Link href={`/dashboard/admin/analytics/${report.previousDay}`} className={navLink}>← {report.previousDay}</Link>
          {report.nextDay && <Link href={`/dashboard/admin/analytics/${report.nextDay}`} className={navLink}>{report.nextDay} →</Link>}
        </nav>
      </div>
    </header>
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{metrics.map(([label, value, before]) => <section key={label} className={panel}><h3 className="text-sm text-warm-gray-600">{label}</h3><p className="mt-3 text-3xl font-semibold tabular-nums">{number(value)}</p><p className="mt-2 text-xs text-warm-gray-500">{change(value, before).replace("vs previous period", "")}</p></section>)}</div>
    <Outcomes report={report} />
    <Hourly report={report} />
    <Sessions report={report} all={allSessions} />
    <section><h3 className="text-2xl font-semibold">Journey funnels</h3><div className="mt-4 grid gap-4 xl:grid-cols-3"><Funnel title="Browse to apply" steps={report.browserFunnel} /><Funnel title="Email applications" steps={report.applicationFunnel} /><Funnel title="Employer submissions" steps={report.employerFunnel} /></div></section>
    <div className="grid gap-4 lg:grid-cols-2"><Breakdown title="Traffic sources" rows={report.sources} /><Breakdown title="Device groups" rows={report.devices} /><Breakdown title="Popular pages" rows={report.pages} unit="events" /><Breakdown title="Tracked actions" rows={report.events} unit="events" /></div>
    <section className={panel}><h3 className="text-xl font-semibold">Job engagement</h3><p className="mt-2 text-sm text-warm-gray-600">Listings with activity this day. “Sent to site” counts every click through /go, including visitors without analytics.</p>{report.jobs.length ? <div className="mt-4 overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr><th scope="col" className={th}>Listing</th><th scope="col" className={th}>Briefs opened</th><th scope="col" className={th}>Apply clicks</th><th scope="col" className={th}>Sent to site</th><th scope="col" className={th}>Emails sent</th></tr></thead><tbody>{report.jobs.map(job => <tr key={job.id}><th scope="row" className="max-w-xs break-words p-2 font-normal"><Link href={`/jobs/${encodeURIComponent(job.id)}`} className="underline underline-offset-4">{job.title}</Link></th><td className="p-2 tabular-nums">{job.briefs}</td><td className="p-2 tabular-nums">{job.clicks}</td><td className="p-2 tabular-nums">{job.sentToSite}</td><td className="p-2 tabular-nums">{job.sent}</td></tr>)}</tbody></table></div> : <p className="mt-4 text-sm text-warm-gray-500">No job interactions this day.</p>}</section>
    {report.creators.length > 0 && <section className={panel}><h3 className="text-xl font-semibold">Creator profiles</h3><div className="mt-4 overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr><th scope="col" className={th}>Creator</th><th scope="col" className={th}>Views</th><th scope="col" className={th}>Visitors</th><th scope="col" className={th}>Media kit views</th></tr></thead><tbody>{report.creators.map(creator => <tr key={creator.slug}><th scope="row" className="max-w-xs break-words p-2 font-normal">{creator.name ? <a href={`/ugc-creators/${creator.slug}`} className="underline underline-offset-4">{creator.name}</a> : <span className="text-warm-gray-500">{creator.slug} (no longer listed)</span>}</th><td className="p-2 tabular-nums">{creator.views}</td><td className="p-2 tabular-nums">{creator.visitors}</td><td className="p-2 tabular-nums">{creator.kitViews}</td></tr>)}</tbody></table></div></section>}
  </div>;
}
