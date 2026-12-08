import type { D1Database } from "@/cloudflare-env";
import { CREATOR_PAGES, type CreatorPage } from "./browser";
import { reportDays } from "./model";

/**
 * Views of creators' public profiles (/ugc-creators/<slug>, its media kit and availability), from consented
 * `creator_profile_view` browser events. A creator's own visits are not sent. Events are kept for 90 days.
 * `visitors` are anonymous analytics sessions, which last 30 minutes, so one person can count more than once.
 */
export type CreatorViewCounts = { views: number; visitors: number };
export type CreatorViewReport = CreatorViewCounts & {
  slug: string; days: number; startsAt: string; endsAt: string; previous: CreatorViewCounts;
  pages: Record<CreatorPage, number>;
  daily: { day: string; views: number }[];
  sources: { label: string; sessions: number }[];
};
export type CreatorViewRow = CreatorViewCounts & { slug: string; name: string | null; kitViews: number };

const COUNTS = "COUNT(*) AS views, COUNT(DISTINCT session_id) AS visitors";
const FOR_CREATOR = "name='creator_profile_view' AND origin='browser' AND json_extract(properties,'$.creator')=? AND received_at>=? AND received_at<?";
const counts = (row: Partial<CreatorViewCounts> | null): CreatorViewCounts => ({ views: Number(row?.views || 0), visitors: Number(row?.visitors || 0) });

/** One creator's profile views over the last 7, 30 or 90 days, with the period before for comparison. */
export async function creatorViewReport(db: D1Database, slug: string, requestedDays = 30, now = new Date()): Promise<CreatorViewReport> {
  const days = reportDays(String(requestedDays));
  const end = now.toISOString(), start = new Date(now.getTime() - days * 86400_000).toISOString();
  const prior = new Date(now.getTime() - days * 2 * 86400_000).toISOString();
  const [current, previous, pages, dailyRows, sources] = await Promise.all([
    db.prepare(`SELECT ${COUNTS} FROM analytics_events WHERE ${FOR_CREATOR}`).bind(slug, start, end).first<CreatorViewCounts>(),
    db.prepare(`SELECT ${COUNTS} FROM analytics_events WHERE ${FOR_CREATOR}`).bind(slug, prior, start).first<CreatorViewCounts>(),
    db.prepare(`SELECT json_extract(properties,'$.creatorPage') AS page, COUNT(*) AS views FROM analytics_events WHERE ${FOR_CREATOR} GROUP BY page`).bind(slug, start, end).all<{ page: string; views: number }>(),
    db.prepare(`SELECT date(received_at, '-4 hours') AS day, COUNT(*) AS views FROM analytics_events WHERE ${FOR_CREATOR} GROUP BY day`).bind(slug, start, end).all<{ day: string; views: number }>(),
    db.prepare(`SELECT source AS label, COUNT(DISTINCT session_id) AS sessions FROM analytics_events WHERE ${FOR_CREATOR} GROUP BY source ORDER BY sessions DESC, label`).bind(slug, start, end).all<{ label: string; sessions: number }>(),
  ]);
  const daily = [];
  // Both boundary days, like the admin report: a rolling window spans days + 1 local dates (UTC−4).
  for (let t = now.getTime() - days * 86400_000; t <= now.getTime(); t += 86400_000) {
    const day = new Date(t - 4 * 3600_000).toISOString().slice(0, 10);
    daily.push({ day, views: Number(dailyRows.results.find(row => row.day === day)?.views || 0) });
  }
  return {
    slug, days, startsAt: start, endsAt: end, ...counts(current), previous: counts(previous),
    pages: Object.fromEntries(CREATOR_PAGES.map(page => [page, Number(pages.results.find(row => row.page === page)?.views || 0)])) as Record<CreatorPage, number>,
    daily, sources: sources.results.map(row => ({ label: row.label, sessions: Number(row.sessions) })),
  };
}

/** The most viewed creator profiles between two times, for the admin report. `name` is null once a creator unlists. */
export async function topCreatorProfiles(db: D1Database, start: string, end: string, limit = 20): Promise<CreatorViewRow[]> {
  const rows = await db.prepare(`SELECT v.slug, json_extract(p.profile_json,'$.name') AS name, v.views, v.visitors, v.kitViews FROM (
      SELECT json_extract(properties,'$.creator') AS slug, ${COUNTS}, SUM(json_extract(properties,'$.creatorPage')='kit') AS kitViews
      FROM analytics_events WHERE name='creator_profile_view' AND origin='browser' AND received_at>=? AND received_at<? GROUP BY slug
    ) v LEFT JOIN board_creator_profiles p ON p.public_slug=v.slug AND p.searchable=1
    ORDER BY v.views DESC, v.visitors DESC, v.slug LIMIT ?`).bind(start, end, limit).all<CreatorViewRow>();
  return rows.results.map(row => ({ slug: row.slug, name: row.name ?? null, views: Number(row.views), visitors: Number(row.visitors), kitViews: Number(row.kitViews || 0) }));
}
