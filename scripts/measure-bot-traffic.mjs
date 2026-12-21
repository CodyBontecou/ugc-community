// Measure automated traffic on ugc.community from Cloudflare's own analytics (GraphQL, sampled).
// Usage: node scripts/measure-bot-traffic.mjs [--days 4] [--end 2026-12-21T00:00:00Z]
// Token: CLOUDFLARE_ZONE_TOKEN or CLOUDFLARE_API_TOKEN (Analytics read on the zone), else wrangler's OAuth login.
// Writes the full result to .perf/bot-traffic-<timestamp>.json (gitignored) and prints a summary.
// The numbers that docs/scraper-defenses.md tracks before and after each edge rule:
//   probes   requests matching the probe-path rule (scripts/cloudflare-edge-rules.mjs)
//   blocked  requests Cloudflare's firewall/rate limit answered (securityAction)
//   peaks    the busiest IP-minutes on public page paths, the input for the rate-limit threshold
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { PAGE_PREFIXES, isProbePath } from "./cloudflare-edge-rules.mjs";

const ZONE = process.env.CLOUDFLARE_ZONE_ID || "11e34d90faeae3c2f09841705e5fcfe4";
const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : fallback; };
const days = Number(arg("days", 4));
const end = new Date(arg("end", new Date().toISOString()));
const start = new Date(end.getTime() - days * 86400_000);

function token() {
  const env = process.env.CLOUDFLARE_ZONE_TOKEN || process.env.CLOUDFLARE_API_TOKEN;
  if (env) return env;
  try { return readFileSync(`${homedir()}/.wrangler/config/default.toml`, "utf8").match(/oauth_token\s*=\s*"([^"]+)"/)[1]; }
  catch { throw new Error("No Cloudflare token: set CLOUDFLARE_ZONE_TOKEN or run `wrangler login`."); }
}
const auth = token();

async function query(groups) {
  const body = Object.entries(groups).map(([alias, { filter, dims, limit = 25, extra = "" }]) =>
    `${alias}: httpRequestsAdaptiveGroups(limit: ${limit}, filter: ${filter}, orderBy: [count_DESC]) { count ${extra} dimensions { ${dims} } }`).join("\n");
  const response = await fetch("https://api.cloudflare.com/client/v4/graphql", {
    method: "POST", headers: { Authorization: `Bearer ${auth}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query: `{ viewer { zones(filter: { zoneTag: "${ZONE}" }) { ${body} } } }` }),
  });
  const json = await response.json();
  if (json.errors?.length) throw new Error(json.errors.map(e => e.message).join("; "));
  return json.data.viewer.zones[0];
}

const window = `datetime_geq: "${start.toISOString()}", datetime_lt: "${end.toISOString()}"`;
const pages = `OR: [{ clientRequestPath: "/" }, ${PAGE_PREFIXES.map(p => `{ clientRequestPath_like: "${p}%" }`).join(", ")}]`;
const data = await query({
  total: { filter: `{ ${window} }`, dims: "edgeResponseStatus", limit: 20 },
  userAgents: { filter: `{ ${window} }`, dims: "userAgent", limit: 30 },
  notFound: { filter: `{ ${window}, edgeResponseStatus: 404 }`, dims: "clientRequestPath", limit: 1000 },
  security: { filter: `{ ${window} }`, dims: "securityAction securitySource", limit: 20 },
  pagePeaks: { filter: `{ ${window}, ${pages} }`, dims: "clientIP datetimeMinute userAgent", limit: 25 },
});

const sum = rows => rows.reduce((n, r) => n + r.count, 0);
const total = sum(data.total);
const probes = data.notFound.filter(r => isProbePath(r.dimensions.clientRequestPath));
const blocked = data.security.filter(r => r.dimensions.securityAction && !["unknown", "", "allow", "skip"].includes(r.dimensions.securityAction));
const summary = {
  window: { start: start.toISOString(), end: end.toISOString(), days },
  sampledRequests: total,
  notFound: sum(data.notFound),
  probeRequests: sum(probes),
  probeShareOf404: +(sum(probes) / Math.max(1, sum(data.notFound))).toFixed(3),
  blockedAtEdge: sum(blocked),
  securityActions: data.security.map(r => ({ ...r.dimensions, count: r.count })),
  pagePeaksPerIpMinute: data.pagePeaks.slice(0, 10).map(r => ({ count: r.count, minute: r.dimensions.datetimeMinute, ua: r.dimensions.userAgent.slice(0, 80) })),
  topUserAgents: data.userAgents.slice(0, 15).map(r => ({ count: r.count, ua: r.dimensions.userAgent.slice(0, 100) })),
};
mkdirSync(".perf", { recursive: true });
const file = `.perf/bot-traffic-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
writeFileSync(file, JSON.stringify({ summary, raw: data }, null, 2));
console.log(JSON.stringify(summary, null, 2));
console.log(`Full result (with client IPs, keep it out of commits): ${file}`);
