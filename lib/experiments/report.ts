import type { D1Database } from "@/cloudflare-env";
import { EXPERIMENT, type ExperimentArm } from "./experiment";

// Session-level results for the running experiment. A session is the existing
// 30-minute anonymous analytics session; one browser keeps its arm across
// sessions, so sessions from the same person are correlated and the
// probabilities below are somewhat optimistic. Treat them as a guide.
// Only sessions that viewed EXPERIMENT.exposurePath count: elsewhere both arms see the same page.

export const METRICS = [
  { key: "openedJob", label: "Opened a job", description: "Viewed a job page, expanded a brief or clicked apply" },
  { key: "engaged", label: "Engaged 30s or more", description: "At least 30 seconds of focused, visible time" },
  { key: "scrolled", label: "Scrolled 75%", description: "Reached 75% of a page" },
  { key: "searched", label: "Searched or filtered jobs", description: "Viewed filtered job results" },
  { key: "briefs", label: "Opened a brief", description: "Expanded a job brief" },
  { key: "applyClicks", label: "Clicked apply", description: "Apply link clicked (intent)" },
  { key: "formStarts", label: "Started a form", description: "Focused any recognised form" },
  { key: "profiles", label: "Saved a profile", description: "Server-confirmed profile save" },
  { key: "applications", label: "Sent an application", description: "Server-confirmed email application" },
  { key: "jobs", label: "Submitted a job", description: "Server-confirmed job submission" },
] as const;
export type MetricKey = typeof METRICS[number]["key"];
export type ArmCounts = { sessions: number; pageviews: number; seconds: number } & Record<MetricKey, number>;
export type MetricResult = {
  key: MetricKey; label: string; description: string; primary: boolean;
  control: { count: number; rate: number }; variant: { count: number; rate: number };
  /** Probability the variant's true rate is higher than control's. Null until both arms have sessions. */
  probabilityVariantBetter: number | null;
  /** 95% interval for variant minus control, in percentage points. */
  difference: { low: number; mid: number; high: number } | null;
  verdict: "not-enough-data" | "variant-likely-better" | "control-likely-better" | "no-clear-difference";
};
export type ExperimentReport = {
  key: string; title: string; description: string; labels: Record<ExperimentArm, string>;
  status: string; startedAt: string; plannedEnd: string; endsAt: string; exposurePath: string;
  arms: Record<ExperimentArm, ArmCounts>; metrics: MetricResult[];
  minimumSessions: number;
  /** What the experiment's own rule says to do now (decide), for isobot and the admin page. */
  recommendation: Recommendation;
};

/**
 * The decision rule every experiment here follows (docs/experiments.md):
 * - the primary metric says control is likely better, at any time: stop and keep control (harm);
 * - otherwise, once plannedEnd has passed: ship the variant ("no clear difference" ships it too);
 * - otherwise keep running. A paused or ended experiment has nothing to decide.
 */
export type Recommendation = { action: "continue" | "stop-keep-control" | "ship-variant" | "none"; reason: string };
export function decide(report: { status: string; plannedEnd: string; metrics: Pick<MetricResult, "primary" | "verdict" | "label">[] }, now: Date): Recommendation {
  if (report.status !== "running") return { action: "none", reason: `The experiment is ${report.status}.` };
  const primary = report.metrics.find(metric => metric.primary);
  if (primary?.verdict === "control-likely-better") return { action: "stop-keep-control", reason: `${primary.label}: control is likely better.` };
  if (now.getTime() >= Date.parse(report.plannedEnd)) return { action: "ship-variant", reason: `The planned end passed and ${primary?.label ?? "the primary metric"} shows no harm (${primary?.verdict ?? "no primary metric"}).` };
  return { action: "continue", reason: `Running until ${report.plannedEnd}; ${primary?.label ?? "the primary metric"}: ${primary?.verdict ?? "none"}.` };
}

/** Per arm, enough sessions and outcomes before a verdict is shown. */
export const MINIMUM_SESSIONS = 100;
const MINIMUM_OUTCOMES = 10;

// Each session takes the arm of its tagged events; per-session flags are then counted per arm.
const QUERY = `WITH tagged AS (
    SELECT * FROM analytics_events
    WHERE received_at >= ? AND received_at < ? AND json_extract(properties,'$.exp') = ?
  ), per_session AS (
    SELECT session_id, MIN(json_extract(properties,'$.arm')) AS arm,
      MAX(CASE WHEN origin='browser' THEN 1 ELSE 0 END) AS browser,
      MAX(name='page_view' AND path = ?) AS exposed,
      SUM(name='page_view') AS pageviews,
      COALESCE(SUM(CASE WHEN name='page_engagement' THEN json_extract(properties,'$.seconds') END),0) AS seconds,
      MAX((name='page_view' AND path='/jobs/:id') OR name IN ('job_brief_open','apply_click')) AS openedJob,
      MAX(name='scroll_depth' AND json_extract(properties,'$.depth') >= 75) AS scrolled,
      MAX(name='job_search') AS searched,
      MAX(name='job_brief_open') AS briefs,
      MAX(name='apply_click') AS applyClicks,
      MAX(name='form_start') AS formStarts,
      MAX(name='profile_saved') AS profiles,
      MAX(name='application_sent') AS applications,
      MAX(name='job_submitted') AS jobs
    FROM tagged GROUP BY session_id
    HAVING COUNT(DISTINCT json_extract(properties,'$.arm')) = 1
  )
  SELECT arm, SUM(browser) AS sessions, SUM(pageviews) AS pageviews, SUM(seconds) AS seconds,
    SUM(openedJob) AS openedJob, SUM(seconds >= 30) AS engaged, SUM(scrolled) AS scrolled, SUM(searched) AS searched,
    SUM(briefs) AS briefs, SUM(applyClicks) AS applyClicks, SUM(formStarts) AS formStarts, SUM(profiles) AS profiles,
    SUM(applications) AS applications, SUM(jobs) AS jobs
  FROM per_session WHERE browser = 1 AND exposed = 1 GROUP BY arm`;

const empty = (): ArmCounts => ({ sessions: 0, pageviews: 0, seconds: 0, openedJob: 0, engaged: 0, scrolled: 0, searched: 0, briefs: 0, applyClicks: 0, formStarts: 0, profiles: 0, applications: 0, jobs: 0 });

export async function experimentReport(db: D1Database, now = new Date()): Promise<ExperimentReport> {
  const rows = await db.prepare(QUERY).bind(EXPERIMENT.startedAt, now.toISOString(), EXPERIMENT.key, EXPERIMENT.exposurePath).all<{ arm: string } & ArmCounts>();
  const arms = { control: empty(), variant: empty() } as Record<ExperimentArm, ArmCounts>;
  for (const row of rows.results) {
    if (row.arm !== "control" && row.arm !== "variant") continue;
    for (const key of Object.keys(arms[row.arm]) as (keyof ArmCounts)[]) arms[row.arm][key] = Number(row[key] || 0);
  }
  const metrics = METRICS.map(metric => compare(metric, arms.control, arms.variant));
  return {
    key: EXPERIMENT.key, title: EXPERIMENT.title, description: EXPERIMENT.description, labels: EXPERIMENT.labels,
    status: EXPERIMENT.status, startedAt: EXPERIMENT.startedAt, plannedEnd: EXPERIMENT.plannedEnd, endsAt: now.toISOString(), exposurePath: EXPERIMENT.exposurePath,
    arms, metrics, minimumSessions: MINIMUM_SESSIONS,
    recommendation: decide({ status: EXPERIMENT.status, plannedEnd: EXPERIMENT.plannedEnd, metrics }, now),
  };
}

// Beta(1 + successes, 1 + failures) posterior per arm, compared with a normal
// approximation of the difference. Deterministic, and accurate enough here.
function posterior(count: number, total: number) {
  const a = 1 + count, b = 1 + total - count, n = a + b;
  return { mean: a / n, variance: (a * b) / (n * n * (n + 1)) };
}
export function normalCdf(x: number) {
  // Abramowitz and Stegun 7.1.26, |error| < 1.5e-7.
  const t = 1 / (1 + 0.3275911 * Math.abs(x) / Math.SQRT2);
  const erf = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-(x * x) / 2);
  return x >= 0 ? (1 + erf) / 2 : (1 - erf) / 2;
}
export function compare(metric: typeof METRICS[number], control: ArmCounts, variant: ArmCounts): MetricResult {
  const c = control[metric.key], v = variant[metric.key];
  const rate = (count: number, total: number) => total ? count / total : 0;
  const base = { key: metric.key, label: metric.label, description: metric.description, primary: metric.key === EXPERIMENT.primaryMetric, control: { count: c, rate: rate(c, control.sessions) }, variant: { count: v, rate: rate(v, variant.sessions) } };
  if (!control.sessions || !variant.sessions) return { ...base, probabilityVariantBetter: null, difference: null, verdict: "not-enough-data" };
  const pc = posterior(c, control.sessions), pv = posterior(v, variant.sessions);
  const mid = pv.mean - pc.mean, sd = Math.sqrt(pc.variance + pv.variance);
  const probability = normalCdf(mid / sd);
  const difference = { low: (mid - 1.96 * sd) * 100, mid: mid * 100, high: (mid + 1.96 * sd) * 100 };
  const enough = control.sessions >= MINIMUM_SESSIONS && variant.sessions >= MINIMUM_SESSIONS && c + v >= MINIMUM_OUTCOMES;
  const verdict = !enough ? "not-enough-data" : probability >= 0.95 ? "variant-likely-better" : probability <= 0.05 ? "control-likely-better" : "no-clear-difference";
  return { ...base, probabilityVariantBetter: probability, difference, verdict };
}
