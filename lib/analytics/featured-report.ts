import type { D1Database } from "@/cloudflare-env";
import { reportDays } from "./model";
import { clickDay } from "../job-board/apply-clicks";
import { FEATURED_DAYS } from "../job-board/featured-terms";

/**
 * Admin report: does a featured listing get more attention than an unfeatured one?
 *
 * Every listing that was live on a local day (America/Puerto_Rico, as in the other reports) counts as one
 * listing-day, either featured (inside its paid window) or not. Rates are per listing-day, so a group with more
 * listings live does not look better for that alone. Days are whole local days: a listing published or featured
 * part way through a day counts for that whole day.
 */
export type Metrics = { impressions: number; briefs: number; clicks: number; sentToSite: number; sent: number };
export type GroupStats = Metrics & { listingDays: number; listings: number };
export type FeaturedPurchase = {
  id: string; title: string; company: string; status: string; paidAt: string; featuredFrom: string | null; featuredUntil: string | null;
  /** The whole checkout: for a Boost, the feature plus the highlight and auto-bump it includes; plus any renewals. */
  amountCents: number; refundedAt: string | null; boost: boolean;
  /** Paid renewals (each FEATURED_DAYS more), not refunded. */
  renewals: number;
  /** Inside the report window, split by whether the listing was featured that day. */
  featured: GroupStats; unfeatured: GroupStats;
};
export type PlacementRow = { via: "feed" | "email"; featured: boolean; impressions: number; briefs: number; averagePosition: number | null };
/** Rail cards (side rails and narrow-screen strips): a paid listing's card, or the "+ Advertise" card when jobId is null. */
export type RailRow = { rail: "side" | "strip"; jobId: string | null; company: string | null; impressions: number; sessions: number; clicks: number };
export type FeaturedReport = {
  days: number; startsAt: string; endsAt: string;
  /** Every paid checkout: features (a Boost counts once), extra rail spots, and add-ons bought on their own. */
  revenue: { purchases: number; grossCents: number; refundedCents: number; netCents: number; activeNow: number };
  featured: GroupStats; unfeatured: GroupStats;
  purchases: FeaturedPurchase[];
  /** From events that carry `featured` (feed and Monday email since this was added); empty for older data. */
  placement: PlacementRow[];
  /** From rail_impression / rail_click (since rail tracking shipped); empty for older data. */
  rail: RailRow[];
  daily: { day: string; featuredLive: number; unfeaturedLive: number; featuredImpressions: number; unfeaturedImpressions: number }[];
};

type JobRow = { id: string; title: string; company: string; status: string; published_at: string | null; closing_at: string | null; updated_at: string;
  featured_paid_at: string | null; featured_until: string | null; featured_amount_cents: number | null; featured_refunded_at: string | null };
const DAY = 86400_000;
const empty = (): GroupStats => ({ impressions: 0, briefs: 0, clicks: 0, sentToSite: 0, sent: 0, listingDays: 0, listings: 0 });
const localDay = (iso: string) => clickDay(new Date(iso));
export const featuredFromIso = (until: string | null) => until ? new Date(Date.parse(until) - FEATURED_DAYS * DAY).toISOString() : null;

/** The last local day a listing was live: its closing date, the day it was closed (its last update), or today. */
function lastLiveDay(job: JobRow, today: string) {
  const ends = [today];
  if (job.closing_at) ends.push(localDay(job.closing_at));
  if (job.status === "closed") ends.push(localDay(job.updated_at));
  return ends.sort()[0];
}

export function perListingDay(stats: GroupStats, key: keyof Metrics) {
  return stats.listingDays ? stats[key] / stats.listingDays : 0;
}

export async function featuredReport(db: D1Database, options: { days?: number } = {}, now = new Date()): Promise<FeaturedReport> {
  const days = reportDays(String(options.days));
  const end = now.toISOString(), start = new Date(now.getTime() - days * DAY).toISOString();
  const firstDay = localDay(start), today = localDay(end);
  const [jobs, events, clicks, placement, purchases, boosts, rail, renewals] = await Promise.all([
    db.prepare(`SELECT id,title,company,status,published_at,closing_at,updated_at,featured_paid_at,featured_until,featured_amount_cents,featured_refunded_at
      FROM board_jobs WHERE status IN ('published','closed') AND published_at IS NOT NULL AND published_at<?`).bind(end).all<JobRow>(),
    db.prepare(`SELECT json_extract(properties,'$.jobId') AS jobId,date(received_at,'-4 hours') AS day,
        COUNT(DISTINCT CASE WHEN name='job_impression' AND origin='browser' THEN session_id END) AS impressions,
        COALESCE(SUM(name='job_brief_open' AND origin='browser'),0) AS briefs,
        COALESCE(SUM(name='apply_click' AND origin='browser'),0) AS clicks,
        COALESCE(SUM(name='application_sent' AND origin='server'),0) AS sent
      FROM analytics_events WHERE name IN ('job_impression','job_brief_open','apply_click','application_sent') AND received_at>=? AND received_at<?
      GROUP BY jobId,day`).bind(start, end).all<{ jobId: string; day: string } & Omit<Metrics, "sentToSite">>(),
    db.prepare("SELECT job_id AS jobId,day,clicks FROM board_apply_clicks WHERE day>=? AND day<=?").bind(firstDay, today).all<{ jobId: string; day: string; clicks: number }>(),
    // Feed events carry a position; email-driven brief opens land on the job page and carry none.
    db.prepare(`SELECT CASE WHEN json_extract(properties,'$.position') IS NULL THEN 'email' ELSE 'feed' END AS via,
        json_extract(properties,'$.featured') AS featured,
        COALESCE(SUM(name='job_impression'),0) AS impressions, COALESCE(SUM(name='job_brief_open'),0) AS briefs,
        AVG(CASE WHEN name='job_impression' THEN json_extract(properties,'$.position') END) AS averagePosition
      FROM analytics_events WHERE origin='browser' AND name IN ('job_impression','job_brief_open') AND json_extract(properties,'$.featured') IS NOT NULL
        AND received_at>=? AND received_at<? GROUP BY via,featured ORDER BY via DESC,featured DESC`).bind(start, end).all<{ via: "feed" | "email"; featured: number; impressions: number; briefs: number; averagePosition: number | null }>(),
    // Add-ons inside a Boost have no payment intent of their own: their money counts, but the Boost is one purchase.
    db.prepare(`WITH paid(purchase, cents, refunded, active) AS (
        SELECT 1, featured_amount_cents, featured_refunded_at IS NOT NULL, featured_refunded_at IS NULL AND featured_until>?1 FROM board_jobs WHERE featured_paid_at IS NOT NULL
        UNION ALL SELECT 1, amount_cents, refunded_at IS NOT NULL, 0 FROM board_featured_spots
        UNION ALL SELECT 1, amount_cents, refunded_at IS NOT NULL, 0 FROM board_featured_renewals
        UNION ALL SELECT payment_intent IS NOT NULL, amount_cents, refunded_at IS NOT NULL, 0 FROM board_job_upgrades)
      SELECT COALESCE(SUM(purchase),0) AS purchases, COALESCE(SUM(cents),0) AS grossCents,
        COALESCE(SUM(CASE WHEN refunded THEN cents END),0) AS refundedCents, COALESCE(SUM(active),0) AS activeNow FROM paid`)
      .bind(end).first<{ purchases: number; grossCents: number; refundedCents: number; activeNow: number }>(),
    db.prepare("SELECT job_id AS jobId, SUM(amount_cents) AS cents FROM board_job_upgrades WHERE payment_intent IS NULL GROUP BY job_id").all<{ jobId: string; cents: number }>(),
    db.prepare(`SELECT json_extract(e.properties,'$.rail') AS rail, json_extract(e.properties,'$.jobId') AS jobId, j.company AS company,
        COALESCE(SUM(e.name='rail_impression'),0) AS impressions,
        COUNT(DISTINCT CASE WHEN e.name='rail_impression' THEN e.session_id END) AS sessions,
        COALESCE(SUM(e.name='rail_click'),0) AS clicks
      FROM analytics_events e LEFT JOIN board_jobs j ON j.id=json_extract(e.properties,'$.jobId')
      WHERE e.origin='browser' AND e.name IN ('rail_impression','rail_click') AND e.received_at>=? AND e.received_at<?
      GROUP BY rail, jobId ORDER BY rail, jobId IS NULL, impressions DESC`).bind(start, end)
      .all<{ rail: "side" | "strip"; jobId: string | null; company: string | null; impressions: number; sessions: number; clicks: number }>(),
    db.prepare("SELECT job_id AS jobId, amount_cents AS cents, previous_until AS previousUntil, starts_at AS startsAt, until FROM board_featured_renewals WHERE refunded_at IS NULL ORDER BY starts_at")
      .all<{ jobId: string; cents: number | null; previousUntil: string | null; startsAt: string; until: string }>(),
  ]);
  // A renewed listing's first window ends where its first renewal began; each renewal adds its own window.
  const renewed = new Map<string, { cents: number; previousUntil: string | null; windows: [string, string][] }>();
  for (const row of renewals.results) {
    const entry = renewed.get(row.jobId) ?? { cents: 0, previousUntil: row.previousUntil, windows: [] };
    entry.cents += Number(row.cents || 0); entry.windows.push([row.startsAt, row.until]);
    renewed.set(row.jobId, entry);
  }
  const boostExtras = new Map(boosts.results.map(row => [row.jobId, Number(row.cents || 0)]));
  const paidCents = (job: JobRow) => Number(job.featured_amount_cents || 0) + (boostExtras.get(job.id) || 0) + (renewed.get(job.id)?.cents || 0);

  const metrics = new Map<string, Metrics>();
  const at = (jobId: string, day: string) => {
    const key = `${jobId}|${day}`;
    if (!metrics.has(key)) metrics.set(key, { impressions: 0, briefs: 0, clicks: 0, sentToSite: 0, sent: 0 });
    return metrics.get(key)!;
  };
  for (const row of events.results) Object.assign(at(row.jobId, row.day), { impressions: Number(row.impressions), briefs: Number(row.briefs), clicks: Number(row.clicks), sent: Number(row.sent) });
  for (const row of clicks.results) at(row.jobId, row.day).sentToSite = Number(row.clicks);

  const dayList: string[] = [];
  for (let t = Date.parse(`${firstDay}T12:00:00Z`); ; t += DAY) { const d = new Date(t).toISOString().slice(0, 10); if (d > today) break; dayList.push(d); }
  const daily = new Map(dayList.map(day => [day, { day, featuredLive: 0, unfeaturedLive: 0, featuredImpressions: 0, unfeaturedImpressions: 0 }]));
  const totals = { featured: empty(), unfeatured: empty() };
  const seen = { featured: new Set<string>(), unfeatured: new Set<string>() };
  const purchaseRows: FeaturedPurchase[] = [];

  for (const job of jobs.results) {
    const from = localDay(job.published_at!), last = lastLiveDay(job, today);
    const renewal = renewed.get(job.id), firstUntil = renewal?.previousUntil ?? job.featured_until;
    const featuredFrom = job.featured_refunded_at ? null : featuredFromIso(firstUntil);
    const windows = job.featured_refunded_at || !featuredFrom || !firstUntil ? [] : [[featuredFrom, firstUntil] as [string, string], ...(renewal?.windows ?? [])]
      .map(([a, b]) => [localDay(a), localDay(b)] as const);
    const own = { featured: empty(), unfeatured: empty() };
    for (const day of dayList) {
      if (day < from || day > last) continue;
      const group = windows.some(([a, b]) => day >= a && day <= b) ? "featured" : "unfeatured";
      const m = metrics.get(`${job.id}|${day}`) || { impressions: 0, briefs: 0, clicks: 0, sentToSite: 0, sent: 0 };
      for (const target of [totals[group], own[group]]) {
        target.listingDays++;
        for (const key of ["impressions", "briefs", "clicks", "sentToSite", "sent"] as const) target[key] += m[key];
      }
      seen[group].add(job.id); own[group].listings = 1;
      const d = daily.get(day)!;
      if (group === "featured") { d.featuredLive++; d.featuredImpressions += m.impressions; } else { d.unfeaturedLive++; d.unfeaturedImpressions += m.impressions; }
    }
    if (job.featured_paid_at) purchaseRows.push({ id: job.id, title: job.title, company: job.company, status: job.status, paidAt: job.featured_paid_at,
      featuredFrom, featuredUntil: job.featured_refunded_at ? null : job.featured_until, amountCents: paidCents(job), refundedAt: job.featured_refunded_at, boost: boostExtras.has(job.id), renewals: renewal?.windows.length ?? 0, ...own });
  }
  totals.featured.listings = seen.featured.size; totals.unfeatured.listings = seen.unfeatured.size;
  // Paid listings that never went live (still in review, or rejected and refunded) still belong in the revenue list.
  const listed = new Set(purchaseRows.map(row => row.id));
  const unpublished = await db.prepare(`SELECT id,title,company,status,featured_paid_at,featured_until,featured_amount_cents,featured_refunded_at FROM board_jobs
    WHERE featured_paid_at IS NOT NULL AND status NOT IN ('published','closed')`).all<JobRow>();
  for (const job of unpublished.results) if (!listed.has(job.id)) purchaseRows.push({ id: job.id, title: job.title, company: job.company, status: job.status, paidAt: job.featured_paid_at!,
    featuredFrom: null, featuredUntil: null, amountCents: paidCents(job), refundedAt: job.featured_refunded_at, boost: boostExtras.has(job.id), renewals: 0, featured: empty(), unfeatured: empty() });
  purchaseRows.sort((a, b) => b.paidAt.localeCompare(a.paidAt));

  const gross = Number(purchases?.grossCents || 0), refunded = Number(purchases?.refundedCents || 0);
  return {
    days, startsAt: start, endsAt: end,
    revenue: { purchases: Number(purchases?.purchases || 0), grossCents: gross, refundedCents: refunded, netCents: gross - refunded, activeNow: Number(purchases?.activeNow || 0) },
    ...totals, purchases: purchaseRows,
    placement: placement.results.map(row => ({ via: row.via, featured: Boolean(row.featured), impressions: Number(row.impressions), briefs: Number(row.briefs), averagePosition: row.averagePosition == null ? null : Number(row.averagePosition) })),
    rail: rail.results.map(row => ({ rail: row.rail, jobId: row.jobId ?? null, company: row.company ?? null, impressions: Number(row.impressions), sessions: Number(row.sessions), clicks: Number(row.clicks) })),
    daily: [...daily.values()],
  };
}
