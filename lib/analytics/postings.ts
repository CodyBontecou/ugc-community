import type { D1Database } from "@/cloudflare-env";
import { combineConversions, conversionRates, type ConversionCounts, type PostingConversions } from "./conversions";
import { reportDays } from "./model";
import { clickDay } from "../job-board/apply-clicks";
import type { ApplicantStatus } from "../job-board/applicant-inbox-terms";
export class PostingNotFound extends Error {}
/** `clicks` are consented browser apply clicks; `sentToSite` are clicks through /go to the brand's site, counted on the server for every visitor (whole local days). */
/** `applications` and `saves` come from the application and saved-job records, so they count every creator, not only those who allow analytics. */
export type PostingMetrics = { impressions: number; briefs: number; clicks: number; sent: number; sessions: number; sentToSite: number; applications: number; saves: number };
export type PostingDay = { day: string; impressions: number; briefs: number; clicks: number; sent: number; sentToSite: number; applications: number; saves: number };
export type PostingRow = PostingMetrics & { id: string; title: string; company: string; status: string; closingAt: string | null; createdAt: string; featuredPaidAt?: string | null; featuredUntil?: string | null; featuredRefundedAt?: string | null; extraSpots?: number;
  /** The open "needs changes" questions (JSON [{field,message}]) and when they lapse, for a listing in that status. */
  changesQuestions?: string | null; changesExpiresAt?: string | null;
  /** The reviewer's brand-facing reason, for a rejected listing (lib/job-board/rejection-email.ts). */
  rejectionReason?: string | null;
  /** The latest changes the brand sent to this live listing (lib/job-board/listing-edits.ts), while they wait or after a no. */
  editStatus?: string | null; editRejectionReason?: string | null; editQuestions?: string | null;
  /** Paid add-ons (lib/job-board/upgrades.ts): active windows, and comma-separated kinds paid but waiting for publication. */
  highlightUntil?: string | null; bumpUntil?: string | null; pendingUpgrades?: string | null; conversions: PostingConversions;
  /** All sent quick-apply applications, whatever the period, and those the poster hasn't labelled yet (lib/job-board/applicant-inbox.ts). */
  applicantsTotal?: number; applicantsNew?: number;
  /** 1 when creators apply only on the brand's own page: featuring it offers to move applications to the inbox (featured.ts inboxOffer). No address here: the report never carries contact emails. */
  linkOnly?: number;
  /** When it first went live, and 1 when creators apply only on the brand's own site (no quick apply). */
  publishedAt?: string | null; ownSite?: number };
/** The same period on the account's other listings, weighted by views; `saves` is the average per listing. */
export type UsualListing = { briefRate: number; applyRate: number; saves: number; phoneRate: number | null };
/** Feed views the other listings need between them before a "usual" means anything. */
export const USUAL_MIN_VIEWS = 20;
export type PostingReport = {
  days: number; startsAt: string; endsAt: string; jobId: string | null;
  totalJobs: number; page: number; pageSize: number;
  current: PostingMetrics; previous: PostingMetrics; conversions: PostingConversions; previousConversions: PostingConversions; jobs: PostingRow[];
  daily: PostingDay[];
  sources: { label: string; sessions: number }[]; devices: { label: string; sessions: number }[];
  /** Only for a single listing. Every sent quick application by the brand's label, whatever the period. */
  applicants?: Record<ApplicantStatus, number>;
  usual?: UsualListing | null;
};
const METRICS = `COUNT(DISTINCT CASE WHEN e.name='job_impression' AND e.origin='browser' THEN e.session_id || ':' || j.id END) AS impressions,
  COALESCE(SUM(e.name='job_brief_open'),0) AS briefs,
  COALESCE(SUM(e.name='apply_click'),0) AS clicks,
  COALESCE(SUM(e.name='application_sent' AND e.origin='server'),0) AS sent,
  COUNT(DISTINCT CASE WHEN e.origin='browser' THEN e.session_id END) AS sessions`;
const EMPTY: PostingMetrics = { impressions: 0, briefs: 0, clicks: 0, sent: 0, sessions: 0, sentToSite: 0, applications: 0, saves: 0 };
export const phoneShare = (mobile = 0, sessions = 0) => sessions ? Math.round(Number(mobile) / Number(sessions) * 100) : null;
export function postingPage(value: unknown) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(10000, Math.max(1, Math.floor(n))) : 1;
}
export async function postingReport(db: D1Database, userId: string, options: { days?: number; jobId?: string | null; page?: number } = {}, now = new Date()): Promise<PostingReport> {
  if (!userId) throw new Error("Account is required");
  const days = reportDays(String(options.days)), jobId = options.jobId || null;
  // Resolve ownership before querying events. Admin status and matching emails never grant ownership.
  if (jobId && !await db.prepare("SELECT id FROM board_jobs WHERE id=? AND submitter_user_id=? AND edit_of IS NULL").bind(jobId, userId).first()) throw new PostingNotFound("Posting not found");
  const scope = `j.submitter_user_id=? AND j.edit_of IS NULL${jobId ? " AND j.id=?" : ""}`;
  const scopeValues = jobId ? [userId, jobId] : [userId];
  const totalJobs = (await db.prepare(`SELECT COUNT(*) AS n FROM board_jobs j WHERE ${scope}`).bind(...scopeValues).first<{ n: number }>())?.n || 0;
  const pageSize = 20, page = Math.min(postingPage(options.page), Math.max(1, Math.ceil(totalJobs / pageSize)));
  const end = now.toISOString(), start = new Date(now.getTime() - days * 86400_000).toISOString(), prior = new Date(now.getTime() - 2 * days * 86400_000).toISOString();
  const base: PostingReport = { days, startsAt: start, endsAt: end, jobId, totalJobs, page, pageSize, current: { ...EMPTY }, previous: { ...EMPTY }, conversions: combineConversions([]), previousConversions: combineConversions([]), jobs: [], daily: [], sources: [], devices: [] };
  if (!totalJobs) return base;
  const events = `e.name IN ('job_impression','job_brief_open','apply_click','application_sent')`;
  const join = `JOIN analytics_events e ON json_extract(e.properties,'$.jobId')=j.id`;
  const filtered = `FROM board_jobs j ${join} WHERE ${scope} AND ${events} AND e.received_at>=? AND e.received_at<?`;
  // All conversion stages follow the first view of the SAME listing in the SAME anonymous session.
  // Aggregate per listing first so one visitor seeing multiple owned jobs gives each job one opportunity.
  const cohorts = (from: string, to: string, source = filtered, values = scopeValues) => db.prepare(`WITH scoped AS (
      SELECT j.id AS jobId,e.session_id,e.name,e.origin,e.occurred_at ${source}
    ), views AS (
      SELECT jobId,session_id,MIN(occurred_at) AS viewed_at FROM scoped
      WHERE name='job_impression' AND origin='browser' GROUP BY jobId,session_id
    ), converted AS (
      SELECT v.jobId,v.session_id,
        MAX(s.name='job_brief_open' AND s.origin='browser') AS opened,
        MAX(s.name='apply_click' AND s.origin='browser') AS applied,
        MAX(s.name='application_sent' AND s.origin='server') AS sent
      FROM views v JOIN scoped s ON s.jobId=v.jobId AND s.session_id=v.session_id AND s.occurred_at>=v.viewed_at
      GROUP BY v.jobId,v.session_id
    ) SELECT jobId,COUNT(*) AS impressions,COALESCE(SUM(opened),0) AS opened,COALESCE(SUM(applied),0) AS applied,COALESCE(SUM(sent),0) AS sent
      FROM converted GROUP BY jobId`).bind(...values, from, to).all<ConversionCounts & { jobId: string }>();
  const sentToSite = (from: string, to: string) => db.prepare(`SELECT c.job_id AS jobId, SUM(c.clicks) AS clicks FROM board_apply_clicks c JOIN board_jobs j ON j.id=c.job_id
    WHERE ${scope} AND c.day>=? AND c.day<=? GROUP BY c.job_id`).bind(...scopeValues, clickDay(new Date(from)), clickDay(new Date(to))).all<{ jobId: string; clicks: number }>();
  // Applications (not failed sends) and saves by listing and local day (UTC−4), from their own tables.
  const records = (table: "board_applications" | "board_saved_jobs", from: string, to: string) => db.prepare(`SELECT r.job_id AS jobId, date(r.created_at,'-4 hours') AS day, COUNT(*) AS n
    FROM ${table} r JOIN board_jobs j ON j.id=r.job_id WHERE ${scope} AND r.created_at>=? AND r.created_at<?${table === "board_applications" ? " AND r.status!='failed'" : ""} GROUP BY r.job_id, day`)
    .bind(...scopeValues, from, to).all<{ jobId: string; day: string; n: number }>();
  const sentDaily = db.prepare(`SELECT c.day, SUM(c.clicks) AS clicks FROM board_apply_clicks c JOIN board_jobs j ON j.id=c.job_id WHERE ${scope} AND c.day>=? AND c.day<=? GROUP BY c.day`)
    .bind(...scopeValues, clickDay(new Date(start)), clickDay(now)).all<{ day: string; clicks: number }>();
  /** What only a single listing's page shows: its applicants by label, and how the account's other listings did. */
  async function listingContext(): Promise<Pick<PostingReport, "applicants" | "usual">> {
    const others = "FROM board_jobs j", mine = "j.submitter_user_id=? AND j.edit_of IS NULL AND j.id!=?", window = "e.received_at>=? AND e.received_at<?";
    const [labels, rates, saves, phones] = await Promise.all([
      db.prepare("SELECT brand_status AS status, COUNT(*) AS n FROM board_applications WHERE job_id=? AND status='sent' GROUP BY brand_status").bind(jobId).all<{ status: ApplicantStatus; n: number }>(),
      cohorts(start, end, `${others} ${join} WHERE ${mine} AND ${events} AND ${window}`, [userId, jobId!]),
      db.prepare(`SELECT r.job_id AS jobId, COUNT(*) AS n ${others} JOIN board_saved_jobs r ON r.job_id=j.id WHERE ${mine} AND r.created_at>=? AND r.created_at<? GROUP BY r.job_id`).bind(userId, jobId, start, end).all<{ jobId: string; n: number }>(),
      db.prepare(`SELECT COUNT(DISTINCT e.session_id) AS sessions, COUNT(DISTINCT CASE WHEN e.device='mobile' THEN e.session_id END) AS mobile ${others} ${join} WHERE ${mine} AND ${events} AND e.origin='browser' AND ${window}`).bind(userId, jobId, start, end).first<{ sessions: number; mobile: number }>(),
    ]);
    const applicants = { new: 0, shortlisted: 0, not_a_fit: 0, hired: 0 };
    for (const row of labels.results) applicants[row.status] = Number(row.n);
    const all = combineConversions(rates.results), seen = new Set(rates.results.map(row => row.jobId));
    if (all.impressions < USUAL_MIN_VIEWS) return { applicants, usual: null };
    const saved = saves.results.reduce((sum, row) => sum + (seen.has(row.jobId) ? Number(row.n) : 0), 0);
    return { applicants, usual: { briefRate: all.briefRate!, applyRate: all.applyRate!, saves: Math.round(saved / seen.size * 10) / 10, phoneRate: phoneShare(phones?.mobile, phones?.sessions) } };
  }
  const [[appsNow, appsBefore, savesNow, savesBefore, sentByDay], [current, previous, jobs, daily, sources, devices, conversions, previousConversions, sentNow, sentBefore]] = await Promise.all([Promise.all([
    records("board_applications", start, end), records("board_applications", prior, start), records("board_saved_jobs", start, end), records("board_saved_jobs", prior, start), sentDaily,
  ]), Promise.all([
    db.prepare(`SELECT ${METRICS} ${filtered}`).bind(...scopeValues, start, end).first<PostingMetrics>(),
    db.prepare(`SELECT ${METRICS} ${filtered}`).bind(...scopeValues, prior, start).first<PostingMetrics>(),
    // LEFT JOIN keeps submissions with zero activity visible in the owner's list.
    db.prepare(`SELECT j.id,j.title,j.company,j.status,j.closing_at AS closingAt,j.created_at AS createdAt,j.featured_paid_at AS featuredPaidAt,j.featured_until AS featuredUntil,j.featured_refunded_at AS featuredRefundedAt,CASE WHEN j.status='rejected' THEN j.rejection_reason END AS rejectionReason,
      (SELECT COALESCE(SUM(s.spots), 0) FROM board_featured_spots s WHERE s.job_id=j.id AND s.refunded_at IS NULL AND s.until>strftime('%Y-%m-%dT%H:%M:%fZ','now')) AS extraSpots,
      j.highlight_until AS highlightUntil,(SELECT c.questions FROM board_job_clarifications c WHERE c.job_id=j.id AND c.answered_at IS NULL AND c.outcome IS NULL ORDER BY c.round DESC LIMIT 1) AS changesQuestions,(SELECT c.expires_at FROM board_job_clarifications c WHERE c.job_id=j.id AND c.answered_at IS NULL AND c.outcome IS NULL ORDER BY c.round DESC LIMIT 1) AS changesExpiresAt,j.bump_until AS bumpUntil,
      (SELECT CASE WHEN e.edit_applied_at IS NULL THEN e.status END FROM board_jobs e WHERE e.edit_of=j.id ORDER BY e.created_at DESC LIMIT 1) AS editStatus,
      (SELECT e.rejection_reason FROM board_jobs e WHERE e.edit_of=j.id AND e.status='rejected' ORDER BY e.created_at DESC LIMIT 1) AS editRejectionReason,
      (SELECT c.questions FROM board_job_clarifications c JOIN board_jobs e ON e.id=c.job_id WHERE e.edit_of=j.id AND e.status='needs_changes' AND c.answered_at IS NULL AND c.outcome IS NULL ORDER BY c.round DESC LIMIT 1) AS editQuestions,
      (j.application_email IS NULL AND j.submitter_email IS NOT NULL) AS linkOnly,j.published_at AS publishedAt,(j.application_email IS NULL) AS ownSite,(SELECT COUNT(*) FROM board_applications a WHERE a.job_id=j.id AND a.status='sent') AS applicantsTotal,(SELECT COUNT(*) FROM board_applications a WHERE a.job_id=j.id AND a.status='sent' AND a.brand_status='new') AS applicantsNew,(SELECT group_concat(u.kind) FROM board_job_upgrades u WHERE u.job_id=j.id AND u.refunded_at IS NULL AND u.starts_at IS NULL) AS pendingUpgrades,${METRICS}
      FROM board_jobs j LEFT JOIN analytics_events e ON json_extract(e.properties,'$.jobId')=j.id AND ${events} AND e.received_at>=? AND e.received_at<?
      WHERE ${scope} GROUP BY j.id ORDER BY j.created_at DESC,j.id LIMIT ? OFFSET ?`)
      .bind(start, end, ...scopeValues, pageSize, (page - 1) * pageSize).all<Omit<PostingRow, "conversions">>(),
    db.prepare(`SELECT date(e.received_at,'-4 hours') AS day,${METRICS} ${filtered} GROUP BY day ORDER BY day`).bind(...scopeValues, start, end).all<{ day: string; impressions: number; briefs: number; clicks: number; sent: number }>(),
    db.prepare(`SELECT e.source AS label,COUNT(DISTINCT e.session_id) AS sessions ${filtered} AND e.origin='browser' GROUP BY e.source ORDER BY sessions DESC,label`).bind(...scopeValues, start, end).all<{ label: string; sessions: number }>(),
    db.prepare(`SELECT e.device AS label,COUNT(DISTINCT e.session_id) AS sessions ${filtered} AND e.origin='browser' GROUP BY e.device ORDER BY sessions DESC,label`).bind(...scopeValues, start, end).all<{ label: string; sessions: number }>(),
    cohorts(start, end), cohorts(prior, start),
    // The previous window ends the day before this one starts, so a boundary day is not counted twice.
    sentToSite(start, end), sentToSite(prior, new Date(new Date(start).getTime() - 86400_000).toISOString()),
  ])]);
  const single = jobId ? await listingContext() : {};
  type Count = { jobId: string; day: string; n: number };
  const sum = (rows: Count[], match: (row: Count) => boolean = () => true) => rows.reduce((total, row) => total + (match(row) ? Number(row.n) : 0), 0);
  const total = (rows: { clicks: number }[]) => rows.reduce((sum, row) => sum + Number(row.clicks), 0);
  for (let t = now.getTime() - days * 86400_000; t <= now.getTime(); t += 86400_000) {
    const day = new Date(t - 4 * 3600_000).toISOString().slice(0, 10);
    const match = daily.results.find(row => row.day === day);
    base.daily.push({ day, impressions: match?.impressions || 0, briefs: match?.briefs || 0, clicks: match?.clicks || 0, sent: match?.sent || 0,
      sentToSite: Number(sentByDay.results.find(row => row.day === day)?.clicks || 0), applications: sum(appsNow.results, row => row.day === day), saves: sum(savesNow.results, row => row.day === day) });
  }
  return { ...base, ...single, current: { ...EMPTY, ...current, sentToSite: total(sentNow.results), applications: sum(appsNow.results), saves: sum(savesNow.results) }, previous: { ...EMPTY, ...previous, sentToSite: total(sentBefore.results), applications: sum(appsBefore.results), saves: sum(savesBefore.results) }, conversions: combineConversions(conversions.results), previousConversions: combineConversions(previousConversions.results),
    jobs: jobs.results.map(job => ({ ...job, applications: sum(appsNow.results, row => row.jobId === job.id), saves: sum(savesNow.results, row => row.jobId === job.id), sentToSite: Number(sentNow.results.find(row => row.jobId === job.id)?.clicks || 0), conversions: conversionRates(conversions.results.find(row => row.jobId === job.id) || { impressions: 0, opened: 0, applied: 0, sent: 0 }) })), sources: sources.results, devices: devices.results };
}
