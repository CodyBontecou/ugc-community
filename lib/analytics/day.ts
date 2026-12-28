import type { D1Database } from "@/cloudflare-env";
import { RETENTION_DAYS } from "./model";
import { PERSON_ACTIONS, PERSON_SECONDS } from "./email-visits";
import { ENGAGED_SECONDS, ENGAGEMENT_EVENTS, windowReport, type WindowReport } from "./report";
import { clickDay } from "../job-board/apply-clicks";

/**
 * One Puerto Rico calendar day (UTC−4, no daylight saving) of the admin report: the same breakdowns as the rolling
 * report, plus hours, what happened in the database that day (accounts, listings, applications, list sign-ups, which
 * count everyone, not only visitors who allow analytics) and the day's anonymous sessions as journeys.
 */
const OFFSET_MS = 4 * 3600_000;
const DAY_MS = 86400_000;
export const SESSION_LIMIT = 200;
/** Events too frequent or too technical to show as journey steps. */
const QUIET_EVENTS = ["web_vital", "job_impression", "rail_impression", "scroll_depth", "page_engagement"];

/** A YYYY-MM-DD local day within analytics retention and not after today, else null. */
export function reportDay(value: string | null | undefined, now = new Date()): string | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const start = Date.parse(`${value}T04:00:00.000Z`);
  if (Number.isNaN(start) || new Date(start - OFFSET_MS).toISOString().slice(0, 10) !== value) return null;
  const today = clickDay(now);
  if (value > today || start < now.getTime() - (RETENTION_DAYS + 1) * DAY_MS) return null;
  return value;
}
export const shiftDay = (day: string, by: number) => new Date(Date.parse(`${day}T00:00:00.000Z`) + by * DAY_MS).toISOString().slice(0, 10);

export type DaySession = {
  id: string; startedAt: string; endedAt: string; source: string; device: string;
  pages: number; seconds: number; engaged: boolean; applied: boolean;
  /** Pages and actions in order; consecutive repeats are collapsed. */
  steps: { kind: "page" | "action"; label: string; jobId?: string }[];
};
export type DayReport = WindowReport & {
  day: string; partial: boolean; previousDay: string; nextDay: string | null;
  hourly: { hour: number; sessions: number; pageviews: number; applyClicks: number }[];
  outcomes: {
    accounts: { id: string; name: string; createdAt: string }[];
    jobs: { id: string; title: string; company: string; status: string; createdAt: string }[];
    applications: { jobId: string; title: string; company: string; count: number }[];
    subscribers: { list: string; source: string; count: number }[];
    saves: number;
  };
  sessions: { total: number; engaged: number; shown: DaySession[]; truncated: boolean };
};

const ACTION_LABELS: Record<string, string> = {
  job_brief_open: "Opened brief", apply_click: "Clicked apply", source_click: "Opened source", navigation_click: "Followed link",
  form_start: "Started form", form_submit: "Submitted form", form_error: "Form error", job_search: "Searched", profile_draft: "Drafted profile",
  application_preview: "Previewed application", rail_click: "Clicked rail card", creator_profile_view: "Viewed creator",
};
type EventRow = { session_id: string; name: string; path: string; source: string; device: string; properties: string; occurred_at: string };

export function buildSessions(rows: EventRow[], titles: Map<string, string>): DaySession[] {
  const sessions = new Map<string, DaySession>();
  for (const row of rows) {
    let s = sessions.get(row.session_id);
    if (!s) sessions.set(row.session_id, s = { id: row.session_id, startedAt: row.occurred_at, endedAt: row.occurred_at, source: row.source, device: row.device, pages: 0, seconds: 0, engaged: false, applied: false, steps: [] });
    s.endedAt = row.occurred_at > s.endedAt ? row.occurred_at : s.endedAt;
    let props: Record<string, unknown> = {};
    try { props = JSON.parse(row.properties); } catch { /* stored by our own writer; ignore if not */ }
    if (row.name === "page_engagement") s.seconds += Number(props.seconds || 0);
    if ((ENGAGEMENT_EVENTS as readonly string[]).includes(row.name)) s.engaged = true;
    if (row.name === "apply_click") s.applied = true;
    if (QUIET_EVENTS.includes(row.name)) continue;
    const jobId = typeof props.jobId === "string" ? props.jobId : undefined;
    let step: DaySession["steps"][number];
    if (row.name === "page_view") { s.pages++; step = { kind: "page", label: row.path }; }
    else {
      const detail = jobId ? titles.get(jobId) || "unavailable listing" : typeof props.form === "string" ? props.form : typeof props.creator === "string" ? props.creator : typeof props.destination === "string" ? props.destination : "";
      step = { kind: "action", label: `${ACTION_LABELS[row.name] || row.name}${detail ? `: ${detail}` : ""}`, ...(jobId ? { jobId } : {}) };
    }
    const last = s.steps.at(-1);
    if (!last || last.kind !== step.kind || last.label !== step.label) s.steps.push(step);
  }
  for (const s of sessions.values()) if (s.seconds >= ENGAGED_SECONDS) s.engaged = true;
  // As in report.ts: mail scanners open the job links in our emails, so an email visit also needs a sign of a person.
  const acted = new Set(rows.filter(row => (PERSON_ACTIONS as readonly string[]).includes(row.name)).map(row => row.session_id));
  for (const s of sessions.values()) if (s.source === "email" && s.seconds < PERSON_SECONDS && !acted.has(s.id)) s.engaged = false;
  return [...sessions.values()].sort((a, b) => a.startedAt.localeCompare(b.startedAt) || a.id.localeCompare(b.id));
}

export async function analyticsDayReport(db: D1Database, day: string, options: { allSessions?: boolean } = {}, now = new Date()): Promise<DayReport> {
  const dayStart = Date.parse(`${day}T04:00:00.000Z`);
  const endMs = Math.min(dayStart + DAY_MS, now.getTime());
  const start = new Date(dayStart).toISOString(), end = new Date(endMs).toISOString();
  const previousDay = shiftDay(day, -1);
  // Compare with the same hours of the day before, so a day in progress isn't measured against a whole one.
  const base = await windowReport(db, { start, end, prevStart: new Date(dayStart - DAY_MS).toISOString(), prevEnd: new Date(endMs - DAY_MS).toISOString(), sentDays: [day, day], prevSentDays: [previousDay, previousDay] });
  const range = [start, end] as const;
  const [hourRows, accounts, jobs, applications, subscribers, saves, events] = await Promise.all([
    db.prepare(`SELECT CAST(strftime('%H', received_at, '-4 hours') AS INTEGER) AS hour, COUNT(DISTINCT CASE WHEN origin='browser' THEN session_id END) AS sessions,
      SUM(name='page_view') AS pageviews, SUM(name='apply_click') AS applyClicks FROM analytics_events WHERE received_at >= ? AND received_at < ? GROUP BY hour`).bind(...range).all<{ hour: number; sessions: number; pageviews: number; applyClicks: number }>(),
    // better-auth stores account times as epoch milliseconds.
    db.prepare(`SELECT id, COALESCE(NULLIF(display_name,''), name) AS name, created_at AS createdAt FROM users WHERE created_at >= ? AND created_at < ? ORDER BY created_at`).bind(dayStart, endMs).all<{ id: string; name: string; createdAt: number }>(),
    db.prepare(`SELECT id, title, company, status, created_at AS createdAt FROM board_jobs WHERE created_at >= ? AND created_at < ? AND edit_of IS NULL ORDER BY created_at`).bind(...range).all<{ id: string; title: string; company: string; status: string; createdAt: string }>(),
    db.prepare(`SELECT job_id AS jobId, job_title AS title, company, COUNT(*) AS count FROM board_applications WHERE created_at >= ? AND created_at < ? AND status != 'failed' GROUP BY job_id ORDER BY count DESC, title`).bind(...range).all<{ jobId: string; title: string; company: string; count: number }>(),
    db.prepare(`SELECT list, source, COUNT(*) AS count FROM email_subscribers WHERE created_at >= ? AND created_at < ? GROUP BY list, source ORDER BY count DESC, list, source`).bind(...range).all<{ list: string; source: string; count: number }>(),
    db.prepare(`SELECT COUNT(*) AS n FROM board_saved_jobs WHERE created_at >= ? AND created_at < ?`).bind(...range).first<{ n: number }>(),
    db.prepare(`SELECT session_id, name, path, source, device, properties, occurred_at FROM analytics_events
      WHERE origin='browser' AND received_at >= ? AND received_at < ? AND name NOT IN ('web_vital','job_impression','rail_impression','scroll_depth')
      ORDER BY session_id, occurred_at, sequence LIMIT 20000`).bind(...range).all<EventRow>(),
  ]);
  const jobIds = [...new Set(events.results.map(row => { try { return JSON.parse(row.properties).jobId as string | undefined; } catch { return undefined; } }).filter((id): id is string => Boolean(id)))];
  const titles = new Map<string, string>();
  // D1 allows 100 bound parameters per statement.
  for (let i = 0; i < jobIds.length; i += 90) {
    const chunk = jobIds.slice(i, i + 90);
    const rows = await db.prepare(`SELECT id, title FROM board_jobs WHERE id IN (${chunk.map(() => "?").join(",")})`).bind(...chunk).all<{ id: string; title: string }>();
    for (const row of rows.results) titles.set(row.id, row.title);
  }
  const all = buildSessions(events.results, titles);
  const listed = options.allSessions ? all : all.filter(s => s.engaged);
  const hourly = Array.from({ length: 24 }, (_, hour) => {
    const row = hourRows.results.find(r => Number(r.hour) === hour);
    return { hour, sessions: Number(row?.sessions || 0), pageviews: Number(row?.pageviews || 0), applyClicks: Number(row?.applyClicks || 0) };
  });
  const today = clickDay(now);
  return {
    ...base, day, partial: day === today, previousDay, nextDay: day < today ? shiftDay(day, 1) : null, hourly,
    outcomes: {
      accounts: accounts.results.map(a => ({ id: a.id, name: a.name, createdAt: new Date(Number(a.createdAt)).toISOString() })),
      jobs: jobs.results, applications: applications.results.map(a => ({ ...a, count: Number(a.count) })),
      subscribers: subscribers.results.map(s => ({ ...s, count: Number(s.count) })), saves: Number(saves?.n || 0),
    },
    sessions: { total: all.length, engaged: all.filter(s => s.engaged).length, shown: listed.slice(0, SESSION_LIMIT), truncated: listed.length > SESSION_LIMIT },
  };
}
