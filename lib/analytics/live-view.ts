import type { D1Database } from "@/cloudflare-env";
import { buildSnapshot, queries, type Snapshot } from "./live-snapshot.mjs";

/** The admin Live tab counts days like the other reports. The Rex view (scripts/live) uses the Mac's own clock. */
export const LIVE_TIME_ZONE = "America/Puerto_Rico";
/** How often the Live tab re-reads while it is visible; the Rex view uses the same 15 s. */
export const LIVE_REFRESH_MS = 15_000;

export type LiveSnapshot = Snapshot & { readMs: number };

/**
 * Reads the same snapshot as `pnpm live` (scripts/live), with one D1 batch of the same five SELECTs. Read-only.
 * `sessions` keeps only the sessions behind apply clicks (today's visitors are already listed): the full map was about
 * a third of the ~330 KB response (measured 2026-12-08). Sign-up emails are included: every caller is admin-only.
 */
export async function readLiveSnapshot(db: D1Database, now = new Date()): Promise<LiveSnapshot> {
  const started = Date.now();
  const results = await db.batch(queries(now, LIVE_TIME_ZONE).map(sql => db.prepare(sql)));
  const snap = buildSnapshot(results.map(r => (r.results ?? []) as Record<string, unknown>[]), now, LIVE_TIME_ZONE);
  const clicked = new Set(snap.clicks.map(c => c.session));
  const sessions = Object.fromEntries(Object.entries(snap.sessions).filter(([id]) => clicked.has(id)));
  return { ...snap, sessions, readMs: Date.now() - started };
}
