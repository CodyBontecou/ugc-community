// Crawl every sitemap URL and fail unless each answers 200, without a redirect,
// a noindex header or meta tag, or a mismatched canonical. Usage:
//   node scripts/verify-sitemap.mjs [base-url]
const base = (process.argv[2] || "https://ugc.community").replace(/\/$/, "");
const userAgent = "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)";
// The edge rate-limits public pages per IP (scripts/cloudflare-edge-rules.mjs), and this crawl is faster
// than that limit. Deploys send UGC_LIVE_CHECK_TOKEN, which skips it; without the token a 429 waits
// out the 10-second block and retries, so a deploy never rolls back over a rate limit.
const headers = { "User-Agent": userAgent, ...(process.env.UGC_LIVE_CHECK_TOKEN ? { "x-ugc-live-check": process.env.UGC_LIVE_CHECK_TOKEN } : {}) };
async function get(url, init = {}) {
  for (let attempt = 1; ; attempt++) {
    const response = await fetch(url, { ...init, headers: { ...headers, ...init.headers } });
    if (response.status !== 429 || attempt === 10) return response;
    await response.body?.cancel();
    await new Promise(resolve => setTimeout(resolve, (Number(response.headers.get("retry-after")) || 10) * 1000 + 500));
  }
}
// /jobs/sitemap.xml lists one page per open job and /ugc-creators/sitemap.xml one per opted-in creator;
// either is empty, not missing, when there is nothing to list.
const urls = [];
for (const path of ["/sitemap.xml", "/jobs/sitemap.xml", "/ugc-creators/sitemap.xml"]) {
  const sitemap = await get(`${base}${path}`);
  if (sitemap.status !== 200) throw new Error(`${path} answered ${sitemap.status}`);
  urls.push(...[...(await sitemap.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]));
}
if (!urls.length) throw new Error("sitemap.xml lists no URLs");
// A few requests at a time: one by one took ~5s for ~60 URLs, and this stays
// gentle on production. Results print in sitemap order.
async function checkUrl(url) {
  const target = base + new URL(url).pathname;
  const response = await get(target, { redirect: "manual", headers: { Accept: "text/html" } });
  const html = await response.text();
  const problems = [];
  if (response.status !== 200) problems.push(`status ${response.status}${response.headers.get("location") ? ` -> ${response.headers.get("location")}` : ""}`);
  if (/noindex/i.test(response.headers.get("x-robots-tag") || "")) problems.push("X-Robots-Tag noindex");
  if (/<meta[^>]+name="robots"[^>]+content="[^"]*noindex/i.test(html)) problems.push("meta robots noindex");
  const canonical = html.match(/<link[^>]+rel="canonical"[^>]+href="([^"]+)"/i)?.[1];
  if (canonical && canonical.replace(/\/$/, "") !== url.replace(/\/$/, "")) problems.push(`canonical ${canonical}`);
  return { url, status: response.status, problems };
}
const results = new Array(urls.length);
let next = 0;
await Promise.all(Array.from({ length: 6 }, async () => {
  while (next < urls.length) { const i = next++; results[i] = await checkUrl(urls[i]); }
}));
const failures = [];
for (const { url, status, problems } of results) {
  console.log(`${problems.length ? "FAIL" : "PASS"} ${status} ${url}${problems.length ? ` (${problems.join(", ")})` : ""}`);
  if (problems.length) failures.push(url);
}
if (failures.length) {
  console.error(`${failures.length} of ${urls.length} sitemap URLs are not indexable 200 pages.`);
  process.exit(1);
}
console.log(`PASS all ${urls.length} sitemap URLs return 200 without noindex.`);
