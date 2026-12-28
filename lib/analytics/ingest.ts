import type { D1Database } from "@/cloudflare-env";
import { batchSchema, HOSTING_ASNS, isDashboardPolling, privacySignal, regionRule, sessionCookie } from "./model";
import { writeEvents } from "./store";
import { isScraperUserAgent } from "./scraper-user-agents.mjs";
import { readBody, sameOrigin } from "../job-board/http";

export type AnalyticsBindings = { JOB_BOARD: D1Database; PUBLIC_API_RATE_LIMITER?: { limit(input: { key: string }): Promise<{ success: boolean }> } };
// `country` is the visitor's ISO country from Cloudflare; null when unknown (local development).
// `asn` is the network the request came from (Cloudflare's cf.asn); events from cloud/hosting networks are dropped.
// `excluded` says the browser is signed in as staff (an admin, or an admin's plus-address alias such as the QA account): the site's own team isn't traffic. Its events are not stored, and
// what this analytics session already recorded (pages seen before signing in) is deleted.
export async function collectEvents(request: Request, bindings: () => Promise<AnalyticsBindings>, production = true, country: string | null = request.headers.get("cf-ipcountry"), asn: number | null = null, excluded: () => Promise<boolean> = async () => false) {
  const headers = { "Cache-Control": "no-store" };
  if (!request.headers.get("origin") || !sameOrigin(request) || request.headers.get("sec-fetch-site") === "cross-site") return new Response(null, { status: 403, headers });
  if (privacySignal(request.headers) || /bot|spider|crawler|headless/i.test(request.headers.get("user-agent") || "")) return new Response(null, { status: 204, headers });
  if (asn !== null && HOSTING_ASNS.has(asn)) return new Response(null, { status: 204, headers });
  // Scrapers that run our script from rotating proxy IPs, which the ASN list can't keep up with (scraper-user-agents.mjs).
  if (isScraperUserAgent(request.headers.get("user-agent"))) return new Response(null, { status: 204, headers });
  let batch;
  try { batch = batchSchema.parse(await readBody(request, 24_000)); }
  catch { return Response.json({ error: "Invalid analytics batch" }, { status: 400, headers }); }
  if (sessionCookie(request.headers) !== batch.sessionId) return new Response(null, { status: 403, headers });
  // Default-on measurement is never stored for opt-in regions, whatever the client decided.
  // An unknown country counts as opt-in in production; local development has no Cloudflare country.
  if (batch.consent === "default" && (country || production) && regionRule(country) === "opt-in") return new Response(null, { status: 204, headers });
  try {
    const env = await bindings();
    if (await excluded()) {
      await env.JOB_BOARD.prepare("DELETE FROM analytics_events WHERE session_id = ?").bind(batch.sessionId).run();
      return new Response(null, { status: 204, headers });
    }
    // Brands' scheduled browsers reloading their dashboard, postings or applicants aren't visits; anything they do there still counts.
    const events = batch.events.filter(event => !isDashboardPolling(event));
    if (!events.length) return new Response(null, { status: 204, headers });
    // Do not persist or log the IP; the edge limiter uses it only as an opaque key.
    const key = request.headers.get("cf-connecting-ip");
    if (!env.PUBLIC_API_RATE_LIMITER || !key) {
      if (production) return new Response(null, { status: 503, headers });
    } else if (!(await env.PUBLIC_API_RATE_LIMITER.limit({ key: `analytics:${key}` })).success) {
      return new Response(null, { status: 429, headers: { ...headers, "Retry-After": "60" } });
    }
    await writeEvents(env.JOB_BOARD, { ...batch, events });
    return new Response(null, { status: 204, headers });
  } catch { return new Response(null, { status: 503, headers }); }
}
