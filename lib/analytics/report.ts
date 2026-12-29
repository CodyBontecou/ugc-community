import { performanceReport } from "./performance";
import type { D1Database } from "@/cloudflare-env";
import { adminReportDays } from "./model";
import { PERSON_SIGNAL } from "./email-visits";
import { clickDay } from "../job-board/apply-clicks";
import { topCreatorProfiles, type CreatorViewRow } from "./creator-views";

export type MetricRow = { label: string; events: number; sessions: number; engaged?: number };
// A session counts as engaged when someone did something or read for a while. Every visit, including audits and
// crawlers that run scripts, sends a page_engagement event on departure, so its presence alone means nothing.
// Visits from email also need a sign of a person: mail scanners open job links, which count as opened briefs (email-visits.ts).
export const ENGAGED_SECONDS = 10;
export const ENGAGEMENT_EVENTS = ["job_brief_open", "apply_click", "navigation_click", "job_search", "form_start", "profile_draft", "application_preview"] as const;
const engagedSessions = (range: string) => `SELECT session_id FROM analytics_events WHERE origin='browser' AND ${range}
  GROUP BY session_id HAVING (SUM(CASE WHEN name='page_engagement' THEN COALESCE(json_extract(properties,'$.seconds'),0) ELSE 0 END) >= ${ENGAGED_SECONDS}
  OR SUM(name IN (${ENGAGEMENT_EVENTS.map(name => `'${name}'`).join(",")})) > 0)
  AND (MIN(source='email')=0 OR ${PERSON_SIGNAL})`;
export type Summary = { sessions: number; pageviews: number; engaged: number; seconds: number; applyClicks: number; sent: number; profiles: number; submissions: number };
export type FunnelStep = { label: string; sessions: number };
export type AnalyticsReport = {
  performance?: Awaited<ReturnType<typeof performanceReport>>;
  days: number; startsAt: string; endsAt: string; current: Summary; previous: Summary;
  daily: { day: string; sessions: number; pageviews: number; applications: number }[];
  /** Clock hours (start instant of each) in the 24-hour report; the first and last are partial. Absent for longer periods. */
  hourly?: { startsAt: string; sessions: number; pageviews: number; applications: number }[];
  pages: MetricRow[]; sources: MetricRow[]; devices: MetricRow[]; events: MetricRow[];
  jobs: { id: string; title: string; briefs: number; clicks: number; sent: number; sentToSite: number }[];
  /** Most viewed public creator profiles (lib/analytics/creator-views.ts). */
  creators: CreatorViewRow[];
  /** Clicks through /go to brand sites, counted on the server for every visitor (lib/job-board/apply-clicks.ts), by whole local days. */
  sentToSite: { current: number; previous: number };
  browserFunnel: FunnelStep[]; applicationFunnel: FunnelStep[]; employerFunnel: FunnelStep[];
};
const SUMMARY = `SELECT
  COUNT(DISTINCT CASE WHEN origin='browser' THEN session_id END) AS sessions,
  SUM(CASE WHEN name='page_view' THEN 1 ELSE 0 END) AS pageviews,
  (SELECT COUNT(*) FROM (${engagedSessions("received_at >= ?1 AND received_at < ?2")})) AS engaged,
  COALESCE(SUM(CASE WHEN name='page_engagement' THEN json_extract(properties,'$.seconds') ELSE 0 END),0) AS seconds,
  SUM(CASE WHEN name='apply_click' THEN 1 ELSE 0 END) AS applyClicks,
  SUM(CASE WHEN name='application_sent' THEN 1 ELSE 0 END) AS sent,
  SUM(CASE WHEN name='profile_saved' THEN 1 ELSE 0 END) AS profiles,
  SUM(CASE WHEN name='job_submitted' THEN 1 ELSE 0 END) AS submissions
  FROM analytics_events WHERE received_at >= ?1 AND received_at < ?2`;
const summary = (row: Partial<Summary> | null): Summary => Object.fromEntries(
  ["sessions", "pageviews", "engaged", "seconds", "applyClicks", "sent", "profiles", "submissions"].map(key => [key, Number(row?.[key as keyof Summary] || 0)])
) as Summary;

// Each stage is the first matching event after the preceding stage in the same session.
// Event times, rather than batch arrival order, preserve funnels across unload beacons.
async function funnel(db: D1Database, start: string, end: string, steps: { label: string; predicate: string }[]) {
  const ctes = [`base AS (SELECT * FROM analytics_events WHERE received_at >= ? AND received_at < ?)`];
  steps.forEach((step, i) => ctes.push(i === 0
    ? `s0 AS (SELECT session_id, MIN(occurred_at) AS at FROM base WHERE ${step.predicate} GROUP BY session_id)`
    : `s${i} AS (SELECT b.session_id, MIN(b.occurred_at) AS at FROM base b JOIN s${i - 1} p ON p.session_id=b.session_id AND b.occurred_at >= p.at WHERE ${step.predicate} GROUP BY b.session_id)`));
  const rows = await db.prepare(`WITH ${ctes.join(",")} ${steps.map((_, i) => `SELECT ${i} AS step, COUNT(*) AS sessions FROM s${i}`).join(" UNION ALL ")}`).bind(start, end).all<{ step: number; sessions: number }>();
  return steps.map((step, i) => ({ label: step.label, sessions: rows.results.find(r => r.step === i)?.sessions || 0 }));
}
/** The instants a report covers, the comparison window before it, and the whole local days (UTC−4) for server-counted clicks. */
export type ReportWindow = { start: string; end: string; prevStart: string; prevEnd: string; sentDays: [string, string]; prevSentDays: [string, string] };
export type WindowReport = Omit<AnalyticsReport, "days" | "daily" | "hourly">;
/** Everything in the admin report that depends only on the time window: the rolling report and the single-day report share it. */
export async function windowReport(db: D1Database, w: ReportWindow): Promise<WindowReport> {
  const { start, end } = w;
  const breakdown = (column: "path" | "name") => db.prepare(`SELECT ${column} AS label, COUNT(*) AS events, COUNT(DISTINCT session_id) AS sessions FROM analytics_events WHERE received_at >= ? AND received_at < ? ${column === "path" ? "AND name='page_view'" : ""} GROUP BY ${column} ORDER BY events DESC, label LIMIT 20`).bind(start, end).all<MetricRow>();
  const [current, previous, pages, events, dimensions, jobs, browserFunnel, applicationFunnel, employerFunnel] = await Promise.all([
    db.prepare(SUMMARY).bind(start, end).first<Summary>(), db.prepare(SUMMARY).bind(w.prevStart, w.prevEnd).first<Summary>(),
    breakdown("path"), breakdown("name"),
    // Attribute a session once, using its first browser event in the selected window.
    db.prepare(`WITH first_events AS (SELECT *, ROW_NUMBER() OVER (PARTITION BY session_id ORDER BY occurred_at,sequence) AS n FROM analytics_events WHERE origin='browser' AND received_at >= ?1 AND received_at < ?2)
      , engaged AS (${engagedSessions("received_at >= ?1 AND received_at < ?2")})
      SELECT 'source' AS dimension, source AS label, COUNT(*) AS sessions, SUM(session_id IN (SELECT session_id FROM engaged)) AS engaged FROM first_events WHERE n=1 GROUP BY source
      UNION ALL SELECT 'device' AS dimension, device AS label, COUNT(*) AS sessions, SUM(session_id IN (SELECT session_id FROM engaged)) AS engaged FROM first_events WHERE n=1 GROUP BY device`).bind(start, end).all<{ dimension: string; label: string; sessions: number; engaged: number }>(),
    db.prepare(`SELECT json_extract(e.properties,'$.jobId') AS id, COALESCE(j.title, 'Unavailable listing') AS title, SUM(e.name='job_brief_open') AS briefs, SUM(e.name='apply_click') AS clicks, SUM(e.name='application_sent') AS sent
      FROM analytics_events e LEFT JOIN board_jobs j ON j.id=json_extract(e.properties,'$.jobId')
      WHERE e.received_at >= ? AND e.received_at < ? AND e.name IN ('job_brief_open','apply_click','application_sent') AND json_extract(e.properties,'$.jobId') IS NOT NULL
      GROUP BY json_extract(e.properties,'$.jobId') ORDER BY clicks DESC,briefs DESC,id LIMIT 20`).bind(start, end).all<{ id: string; title: string; briefs: number; clicks: number; sent: number }>(),
    funnel(db, start, end, [{ label: "Viewed the job board", predicate: "name='page_view' AND path IN ('/','/jobs')" }, { label: "Opened a brief", predicate: "name='job_brief_open'" }, { label: "Clicked apply", predicate: "name='apply_click'" }]),
    funnel(db, start, end, [{ label: "Viewed email application", predicate: "name='page_view' AND path='/jobs/:id/apply'" }, { label: "Started application", predicate: "name='form_start' AND json_extract(properties,'$.form')='application'" }, { label: "Previewed application", predicate: "name='application_preview'" }, { label: "Application accepted by email provider", predicate: "name='application_sent' AND origin='server'" }]),
    funnel(db, start, end, [{ label: "Viewed post a job", predicate: "name='page_view' AND path='/post-job'" }, { label: "Started job form", predicate: "name='form_start' AND json_extract(properties,'$.form')='job'" }, { label: "Job saved for review", predicate: "name='job_submitted' AND origin='server'" }]),
  ]);
  const [sentRows, sentPrevious, creators, performance] = await Promise.all([
    db.prepare(`SELECT c.job_id AS id, COALESCE(j.title, 'Unavailable listing') AS title, SUM(c.clicks) AS clicks FROM board_apply_clicks c LEFT JOIN board_jobs j ON j.id=c.job_id
      WHERE c.day >= ? AND c.day <= ? GROUP BY c.job_id ORDER BY clicks DESC, c.job_id`).bind(...w.sentDays).all<{ id: string; title: string; clicks: number }>(),
    db.prepare(`SELECT COALESCE(SUM(clicks),0) AS clicks FROM board_apply_clicks WHERE day >= ? AND day <= ?`).bind(...w.prevSentDays).first<{ clicks: number }>(),
    topCreatorProfiles(db, start, end),
    performanceReport(db, start, end),
  ]);
  const sentByJob = new Map(sentRows.results.map(row => [row.id, Number(row.clicks)]));
  const jobRows = jobs.results.map(job => ({ ...job, sentToSite: sentByJob.get(job.id) || 0 }));
  for (const row of sentRows.results) if (!jobRows.some(job => job.id === row.id)) jobRows.push({ id: row.id, title: row.title, briefs: 0, clicks: 0, sent: 0, sentToSite: Number(row.clicks) });
  const topJobs = jobRows.sort((a, b) => Math.max(b.clicks, b.sentToSite) - Math.max(a.clicks, a.sentToSite) || b.briefs - a.briefs || a.id.localeCompare(b.id)).slice(0, 20);
  const dimension = (type: string) => dimensions.results.filter(r => r.dimension === type).map(r => ({ label: r.label, events: r.sessions, sessions: r.sessions, engaged: Number(r.engaged || 0) })).sort((a, b) => b.sessions - a.sessions);
  return { performance, startsAt: start, endsAt: end, current: summary(current), previous: summary(previous), pages: pages.results, events: events.results, sources: dimension("source"), devices: dimension("device"), jobs: topJobs, creators, sentToSite: { current: [...sentByJob.values()].reduce((a, b) => a + b, 0), previous: Number(sentPrevious?.clicks || 0) }, browserFunnel, applicationFunnel, employerFunnel };
}
async function hourlyTraffic(db: D1Database, start: string, end: string) {
  const rows = await db.prepare(`SELECT strftime('%Y-%m-%dT%H:00:00.000Z', received_at) AS startsAt, COUNT(DISTINCT CASE WHEN origin='browser' THEN session_id END) AS sessions, SUM(name='page_view') AS pageviews, SUM(name='application_sent') AS applications FROM analytics_events WHERE received_at >= ? AND received_at < ? GROUP BY startsAt`).bind(start, end).all<{ startsAt: string; sessions: number; pageviews: number; applications: number }>();
  const hours = [];
  for (let t = Math.floor(Date.parse(start) / 3600_000) * 3600_000; t < Date.parse(end); t += 3600_000) {
    const startsAt = new Date(t).toISOString();
    hours.push(rows.results.find(row => row.startsAt === startsAt) || { startsAt, sessions: 0, pageviews: 0, applications: 0 });
  }
  return hours;
}
export async function analyticsReport(db: D1Database, requestedDays = 30, now = new Date()): Promise<AnalyticsReport> {
  const days = adminReportDays(String(requestedDays));
  const end = now.toISOString(), start = new Date(now.getTime() - days * 86400_000).toISOString();
  const prior = new Date(now.getTime() - days * 2 * 86400_000).toISOString();
  const dayBefore = (iso: string) => clickDay(new Date(new Date(iso).getTime() - 86400_000));
  // Clicks through /go are stored per local day. 24 hours touch two of them, so compare with the two days before those.
  const prevSentDays: [string, string] = [days === 1 ? dayBefore(prior) : clickDay(new Date(prior)), dayBefore(start)];
  const [base, dailyRows, hourly] = await Promise.all([
    windowReport(db, { start, end, prevStart: prior, prevEnd: start, sentDays: [clickDay(new Date(start)), clickDay(now)], prevSentDays }),
    db.prepare(`SELECT date(received_at, '-4 hours') AS day, COUNT(DISTINCT CASE WHEN origin='browser' THEN session_id END) AS sessions, SUM(name='page_view') AS pageviews, SUM(name='application_sent') AS applications FROM analytics_events WHERE received_at >= ? AND received_at < ? GROUP BY day ORDER BY day`).bind(start, end).all<{ day: string; sessions: number; pageviews: number; applications: number }>(),
    days === 1 ? hourlyTraffic(db, start, end) : undefined,
  ]);
  const daily = [];
  // Include both boundary days, because rolling windows can span days + 1 local dates.
  for (let t = now.getTime() - days * 86400_000; t <= now.getTime(); t += 86400_000) {
    const day = new Date(t - 4 * 3600_000).toISOString().slice(0, 10);
    daily.push(dailyRows.results.find(row => row.day === day) || { day, sessions: 0, pageviews: 0, applications: 0 });
  }
  return { ...base, days, daily, ...(hourly && { hourly }) };
}
export function reportCsv(report: AnalyticsReport) {
  const cell = (value: string | number) => `"${String(value).replace(/^[=+@\-\t\r]/, "'$&").replaceAll('"', '""')}"`;
  const rows: (string | number)[][] = [["Section", "Label", "Events", "Sessions", "Engaged sessions"]];
  for (const section of ["pages", "sources", "devices", "events"] as const) for (const row of report[section]) rows.push([section, row.label, row.events, row.sessions, row.engaged ?? ""]);
  for (const row of report.daily) rows.push(["daily pageviews", row.day, row.pageviews, row.sessions]);
  for (const row of report.hourly || []) rows.push(["hourly pageviews", row.startsAt, row.pageviews, row.sessions]);
  for (const section of ["browserFunnel", "applicationFunnel", "employerFunnel"] as const) for (const row of report[section]) rows.push([section, row.label, "", row.sessions]);
  for (const row of report.jobs) rows.push(["job apply clicks", `${row.id}: ${row.title}`, row.clicks, ""]);
  for (const row of report.jobs) rows.push(["job sent to site", `${row.id}: ${row.title}`, row.sentToSite, ""]);
  for (const row of report.creators) rows.push(["creator profile views", row.name ? `${row.slug}: ${row.name}` : row.slug, row.views, row.visitors]);
  for (const row of report.performance || []) rows.push(["performance p75", row.metric, row.p75, row.samples]);
  return rows.map(row => row.map(cell).join(",")).join("\r\n");
}
