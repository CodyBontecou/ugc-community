// Crawl every sitemap URL and fail unless each answers 200, without a redirect,
// a noindex header or meta tag, or a mismatched canonical. Usage:
//   node scripts/verify-sitemap.mjs [base-url]
const base = (process.argv[2] || "https://ugc.community").replace(/\/$/, "");
const userAgent = "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)";
// /jobs/sitemap.xml lists one page per open job and /ugc-creators/sitemap.xml one per opted-in creator;
// either is empty, not missing, when there is nothing to list.
const urls = [];
for (const path of ["/sitemap.xml", "/jobs/sitemap.xml", "/ugc-creators/sitemap.xml"]) {
  const sitemap = await fetch(`${base}${path}`, { headers: { "User-Agent": userAgent } });
  if (sitemap.status !== 200) throw new Error(`${path} answered ${sitemap.status}`);
  urls.push(...[...(await sitemap.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]));
}
if (!urls.length) throw new Error("sitemap.xml lists no URLs");
// A few requests at a time: one by one took ~5s for ~60 URLs, and this stays
// gentle on production. Results print in sitemap order.
async function checkUrl(url) {
  const target = base + new URL(url).pathname;
  const response = await fetch(target, { redirect: "manual", headers: { "User-Agent": userAgent, Accept: "text/html" } });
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
