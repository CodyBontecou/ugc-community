// Exact user agents of scrapers that run in a real browser, shared by the analytics collector (lib/analytics/ingest.ts)
// and the Cloudflare challenge rule (scripts/cloudflare-edge-rules.mjs). Plain JS so the edge-rules script runs without a build.
//
// Added 2026-12-21: a scraper of the /ugc-creators directory through a rotating proxy pool (one IP per request; GTT,
// Oxylabs/code200/Bite, Datacamp, M247, Web2Objects, Ace Data Centers, ...). One user agent loads whole pages and runs our
// script (so it showed up as ~55 one-page "visitors" a day from 2026-12-18), the other fetches HTML only. Real visitors run
// Chrome 154-159; in 2026-12-18..21 every request with these exact strings came from that pool. Matching is exact, so a
// person on one of these old builds is only challenged (and passes), and the list goes stale as soon as the scraper changes
// its user agent: measure again with scripts/measure-bot-traffic.mjs and docs/scraper-defenses.md.
export const SCRAPER_USER_AGENTS = Object.freeze([
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/152.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36",
]);

/** True when the request's user agent is one of the scrapers above. */
export function isScraperUserAgent(userAgent) {
  return typeof userAgent === "string" && SCRAPER_USER_AGENTS.includes(userAgent.trim());
}
