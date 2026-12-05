import type { D1Database } from "@/cloudflare-env";
import { DESIGN_EXPERIMENT, type DesignArm } from "./design";

// Session-level results for the design experiment. A session is the existing
// 30-minute anonymous analytics session; one browser keeps its arm across
// sessions, so sessions from the same person are correlated and the
// probabilities below are somewhat optimistic. Treat them as a guide.

export const METRICS = [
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
  key: MetricKey; label: string; description: string;
  control: { count: number; rate: number }; glaze: { count: number; rate: number };
  /** Probability glaze's true rate is higher than control's. Null until both arms have sessions. */
  probabilityGlazeBetter: number | null;
  /** 95% interval for glaze minus control, in percentage points. */
  difference: { low: number; mid: number; high: number } | null;
  verdict: "not-enough-data" | "glaze-likely-better" | "control-likely-better" | "no-clear-difference";
};
export type ExperimentReport = {
  key: string; status: string; startedAt: string; endsAt: string;
  arms: Record<DesignArm, ArmCounts>; metrics: MetricResult[];
  minimumSessions: number;
};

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
      SUM(name='page_view') AS pageviews,
      COALESCE(SUM(CASE WHEN name='page_engagement' THEN json_extract(properties,'$.seconds') END),0) AS seconds,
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
    SUM(seconds >= 30) AS engaged, SUM(scrolled) AS scrolled, SUM(searched) AS searched, SUM(briefs) AS briefs,
    SUM(applyClicks) AS applyClicks, SUM(formStarts) AS formStarts, SUM(profiles) AS profiles,
    SUM(applications) AS applications, SUM(jobs) AS jobs
  FROM per_session WHERE browser = 1 GROUP BY arm`;

const empty = (): ArmCounts => ({ sessions: 0, pageviews: 0, seconds: 0, engaged: 0, scrolled: 0, searched: 0, briefs: 0, applyClicks: 0, formStarts: 0, profiles: 0, applications: 0, jobs: 0 });

export async function experimentReport(db: D1Database, now = new Date()): Promise<ExperimentReport> {
  const rows = await db.prepare(QUERY).bind(DESIGN_EXPERIMENT.startedAt, now.toISOString(), DESIGN_EXPERIMENT.key).all<{ arm: string } & ArmCounts>();
  const arms = { control: empty(), glaze: empty() } as Record<DesignArm, ArmCounts>;
  for (const row of rows.results) {
    if (row.arm !== "control" && row.arm !== "glaze") continue;
    for (const key of Object.keys(arms[row.arm]) as (keyof ArmCounts)[]) arms[row.arm][key] = Number(row[key] || 0);
  }
  return {
    key: DESIGN_EXPERIMENT.key, status: DESIGN_EXPERIMENT.status, startedAt: DESIGN_EXPERIMENT.startedAt, endsAt: now.toISOString(),
    arms, metrics: METRICS.map(metric => compare(metric, arms.control, arms.glaze)), minimumSessions: MINIMUM_SESSIONS,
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
export function compare(metric: typeof METRICS[number], control: ArmCounts, glaze: ArmCounts): MetricResult {
  const c = control[metric.key], g = glaze[metric.key];
  const rate = (count: number, total: number) => total ? count / total : 0;
  const base = { key: metric.key, label: metric.label, description: metric.description, control: { count: c, rate: rate(c, control.sessions) }, glaze: { count: g, rate: rate(g, glaze.sessions) } };
  if (!control.sessions || !glaze.sessions) return { ...base, probabilityGlazeBetter: null, difference: null, verdict: "not-enough-data" };
  const pc = posterior(c, control.sessions), pg = posterior(g, glaze.sessions);
  const mid = pg.mean - pc.mean, sd = Math.sqrt(pc.variance + pg.variance);
  const probability = normalCdf(mid / sd);
  const difference = { low: (mid - 1.96 * sd) * 100, mid: mid * 100, high: (mid + 1.96 * sd) * 100 };
  const enough = control.sessions >= MINIMUM_SESSIONS && glaze.sessions >= MINIMUM_SESSIONS && c + g >= MINIMUM_OUTCOMES;
  const verdict = !enough ? "not-enough-data" : probability >= 0.95 ? "glaze-likely-better" : probability <= 0.05 ? "control-likely-better" : "no-clear-difference";
  return { ...base, probabilityGlazeBetter: probability, difference, verdict };
}
