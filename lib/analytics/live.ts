import type { D1Database } from "@/cloudflare-env";

/** A browser session counts as live if it sent any event within this window. */
export const LIVE_WINDOW_MINUTES = 5;

export interface LiveVisitors {
  /** Consented browser sessions active in the last LIVE_WINDOW_MINUTES. */
  active: number;
  /** Consented browser sessions active in the last 30 minutes. */
  last30: number;
  /** Where live sessions are now: each session's latest page, top 5. */
  pages: { path: string; sessions: number }[];
  /** Latest browser event ever received, so a quiet site and broken tracking can be told apart. */
  lastEventAt: string | null;
  checkedAt: string;
}

export async function liveVisitors(db: D1Database, now = new Date()): Promise<LiveVisitors> {
  const since = (minutes: number) => new Date(now.getTime() - minutes * 60_000).toISOString();
  const live = since(LIVE_WINDOW_MINUTES), recent = since(30), end = now.toISOString();
  const [counts, pages, last] = await Promise.all([
    db.prepare(`SELECT COUNT(DISTINCT CASE WHEN received_at >= ? THEN session_id END) AS active, COUNT(DISTINCT session_id) AS last30
      FROM analytics_events WHERE origin = 'browser' AND received_at >= ? AND received_at <= ?`).bind(live, recent, end).first<{ active: number; last30: number }>(),
    db.prepare(`SELECT path, COUNT(*) AS sessions FROM (
        SELECT session_id, path, ROW_NUMBER() OVER (PARTITION BY session_id ORDER BY sequence DESC) AS latest
        FROM analytics_events WHERE origin = 'browser' AND received_at >= ? AND received_at <= ?
      ) WHERE latest = 1 GROUP BY path ORDER BY sessions DESC, path LIMIT 5`).bind(live, end).all<{ path: string; sessions: number }>(),
    db.prepare(`SELECT MAX(received_at) AS at FROM analytics_events WHERE origin = 'browser'`).first<{ at: string | null }>(),
  ]);
  return { active: counts?.active ?? 0, last30: counts?.last30 ?? 0, pages: pages.results, lastEventAt: last?.at ?? null, checkedAt: end };
}
