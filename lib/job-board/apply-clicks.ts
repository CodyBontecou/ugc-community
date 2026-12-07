import type { D1Database } from "@/cloudflare-env";
import { applyLink } from "./display";
export { goPath } from "./display";
import { VISIBLE, visibleBindings } from "./search";

/**
 * Outbound Apply links go through /go/<jobId>, which counts the click here and redirects to the brand's site with
 * our utm tags. Browser analytics misses opt-in regions, privacy signals and blockers; this count does not, and it
 * stores nothing about the visitor. See docs/analytics.md, "Server-counted apply clicks".
 */

// Crawlers, link unfurlers and monitoring tools; they follow links without anyone clicking.
const AUTOMATED = /bot|spider|crawl|slurp|headless|preview|fetch|monitor|scan|curl|wget|python|httpclient|go-http|axios|node-fetch|okhttp|java\/|facebookexternalhit|embedly|whatsapp|telegram|discord|slack|bluesky|lighthouse|pagespeed/i;

/** Whether a request to /go is a person's click worth counting. The redirect happens either way. */
export function countableClick(request: Request) {
  if (request.method !== "GET") return false;
  const ua = request.headers.get("user-agent") || "";
  if (!ua || AUTOMATED.test(ua)) return false;
  const purpose = `${request.headers.get("sec-purpose") || ""} ${request.headers.get("purpose") || ""} ${request.headers.get("x-moz") || ""}`;
  return !/prefetch|prerender/i.test(purpose);
}

/** The local reporting day (UTC-4), matching date(received_at,'-4 hours') in the analytics reports. */
export const clickDay = (now: Date) => new Date(now.getTime() - 4 * 3600_000).toISOString().slice(0, 10);

/** Where /go/<jobId> sends the visitor: the tagged brand link for a live listing, else the listing page. */
export async function applyDestination(db: D1Database, jobId: string, now = new Date()) {
  const row = await db.prepare(`SELECT id, application_url FROM board_jobs WHERE id=? AND ${VISIBLE}`).bind(jobId, ...visibleBindings(now.toISOString())).first<{ id: string; application_url: string | null }>();
  const url = row?.application_url ? applyLink(row.application_url, row.id) : null;
  return url ? { url, live: true as const } : { url: `/jobs/${encodeURIComponent(jobId)}`, live: false as const };
}

export async function recordApplyClick(db: D1Database, jobId: string, now = new Date()) {
  await db.prepare(`INSERT INTO board_apply_clicks (job_id, day, clicks) VALUES (?, ?, 1)
    ON CONFLICT (job_id, day) DO UPDATE SET clicks = clicks + 1`).bind(jobId, clickDay(now)).run();
}

/** Server-counted clicks per listing between two instants (whole local days that overlap the range). */
export async function applyClicksByJob(db: D1Database, jobIds: string[], start: string, end: string) {
  if (!jobIds.length) return new Map<string, number>();
  const rows = await db.prepare(`SELECT job_id AS jobId, SUM(clicks) AS clicks FROM board_apply_clicks
    WHERE job_id IN (${jobIds.map(() => "?").join(",")}) AND day >= ? AND day <= ? GROUP BY job_id`)
    .bind(...jobIds, clickDay(new Date(start)), clickDay(new Date(end))).all<{ jobId: string; clicks: number }>();
  return new Map(rows.results.map(row => [row.jobId, Number(row.clicks)]));
}
