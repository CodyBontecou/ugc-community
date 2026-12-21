// Cloudflare edge rules for ugc.community against scanners and scrapers (docs/scraper-defenses.md).
// The zone is on the Free plan: 5 custom rules, 1 rate-limiting rule (10 s period, 10 s block, per IP).
//
//   node scripts/cloudflare-edge-rules.mjs            # dry run: print the rules and what would change
//   node scripts/cloudflare-edge-rules.mjs --apply    # write them to the zone
//   node scripts/cloudflare-edge-rules.mjs --remove   # take our rules off again (rollback)
//
// Needs CLOUDFLARE_ZONE_TOKEN: a token with "Zone WAF: Edit" on ugc.community (wrangler's OAuth login
// can only read zones). --apply also needs UGC_LIVE_CHECK_TOKEN, the value our live checks send in
// the x-ugc-live-check header so the rate limit never blocks a deploy's verification (deploy.yml).
// Only rules whose ref starts with "ugc-" are ours; any other rule in the zone is left as it is.

import { SCRAPER_USER_AGENTS } from "../lib/analytics/scraper-user-agents.mjs";

/** Public page paths the rate limit counts ("/" too). The API and MCP have their own limiter. */
export const PAGE_PREFIXES = ["/jobs", "/ugc-jobs", "/ugc-creators", "/companies", "/creators", "/collabs"];

/** File endings nothing on the site serves and scanners ask for (seen in the 404 log, 2026-12-17..20). */
const PROBE_ENDINGS = [".sql", ".bak", ".old", ".swp", ".tfvars", ".pem", ".key", ".yml", ".yaml", ".7z", ".log", ".conf", ".ini", ".db", ".env"];

/** Mirror of the probe rule's expression, for tests and for scripts/measure-bot-traffic.mjs. */
export function isProbePath(path) {
  return (path.includes("/.") && !path.startsWith("/.well-known/"))
    || path.includes(".php")
    || path.includes("/wp-")
    || PROBE_ENDINGS.some(ending => path.endsWith(ending));
}

const PATH = "http.request.uri.path";
const quote = value => JSON.stringify(value);
export const PROBE_EXPRESSION = [
  `(${PATH} contains "/." and not starts_with(${PATH}, "/.well-known/"))`,
  `${PATH} contains ".php"`,
  `${PATH} contains "/wp-"`,
  ...PROBE_ENDINGS.map(ending => `ends_with(${PATH}, ${quote(ending)})`),
].join(" or ");
export const PAGE_EXPRESSION = [`${PATH} eq "/"`, ...PAGE_PREFIXES.map(prefix => `starts_with(${PATH}, ${quote(prefix)})`)].join(" or ");

/**
 * Paths the scraper challenge leaves alone: the API, MCP, feeds and well-known files are for machines and can't show a
 * challenge page, and the analytics collector drops these user agents itself.
 */
export const CHALLENGE_EXEMPT_PREFIXES = ["/api/", "/mcp", "/.well-known/"];
export const SCRAPER_EXPRESSION = `http.user_agent in {${SCRAPER_USER_AGENTS.map(quote).join(" ")}} and not cf.client.bot and not (${
  CHALLENGE_EXEMPT_PREFIXES.map(prefix => `starts_with(${PATH}, ${quote(prefix)})`).join(" or ")})`;

/** Page requests one IP may make in 10 s. Busiest real visitor 2026-12-17..20: 29 a minute; scrapers 110-164. */
export const PAGE_LIMIT = 20;

export function customRules(liveCheckToken) {
  return [
    {
      ref: "ugc-skip-rate-limit",
      description: "ugc: verified bots and our live checks skip the page rate limit",
      expression: `cf.client.bot or any(http.request.headers["x-ugc-live-check"][*] eq ${quote(liveCheckToken)})`,
      action: "skip",
      action_parameters: { phases: ["http_ratelimit"] },
    },
    { ref: "ugc-block-probes", description: "ugc: block scanner probes for secrets and CMS files", expression: PROBE_EXPRESSION, action: "block" },
    { ref: "ugc-challenge-scrapers", description: "ugc: managed challenge for known proxy-pool scraper user agents", expression: SCRAPER_EXPRESSION, action: "managed_challenge" },
  ];
}

export const rateLimitRules = () => [{
  ref: "ugc-page-rate-limit",
  description: `ugc: more than ${PAGE_LIMIT} page requests in 10 s from one IP`,
  expression: PAGE_EXPRESSION,
  action: "block",
  ratelimit: { characteristics: ["cf.colo.id", "ip.src"], period: 10, requests_per_period: PAGE_LIMIT, mitigation_timeout: 10 },
}];

/** Our rules replace the old copies of themselves; other rules keep their order, ours go first. */
export function merge(existing, ours) {
  return [...ours, ...existing.filter(rule => !rule.ref?.startsWith("ugc-")).map(({ id, version, last_updated, ...rule }) => ({ id, ...rule }))];
}

async function main() {
  const apply = process.argv.includes("--apply");
  const remove = process.argv.includes("--remove");
  const zone = process.env.CLOUDFLARE_ZONE_ID || "11e34d90faeae3c2f09841705e5fcfe4";
  const token = process.env.CLOUDFLARE_ZONE_TOKEN;
  const liveCheck = process.env.UGC_LIVE_CHECK_TOKEN;
  if ((apply || remove) && !token) throw new Error("Set CLOUDFLARE_ZONE_TOKEN (Zone WAF: Edit on ugc.community).");
  if (apply && !liveCheck) throw new Error("Set UGC_LIVE_CHECK_TOKEN, or the rate limit would block the deploy's live checks.");

  const api = async (method, path, body) => {
    const response = await fetch(`https://api.cloudflare.com/client/v4/zones/${zone}${path}`, {
      method, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: body && JSON.stringify(body),
    });
    const json = await response.json();
    if (response.status === 404 && method === "GET") return null;
    if (!json.success) throw new Error(`${method} ${path}: ${JSON.stringify(json.errors)}`);
    return json.result;
  };

  for (const [phase, ours] of [["http_request_firewall_custom", customRules(liveCheck ?? "<UGC_LIVE_CHECK_TOKEN>")], ["http_ratelimit", rateLimitRules()]]) {
    const wanted = remove ? [] : ours;
    if (!token) { console.log(`# ${phase} (dry run, zone not read)\n${JSON.stringify(wanted, null, 2)}`); continue; }
    const current = await api("GET", `/rulesets/phases/${phase}/entrypoint`);
    const rules = merge(current?.rules ?? [], wanted);
    const before = (current?.rules ?? []).filter(rule => rule.ref?.startsWith("ugc-")).map(rule => rule.ref);
    console.log(`# ${phase}: ours before [${before.join(", ")}], after [${wanted.map(rule => rule.ref).join(", ")}], others kept: ${rules.length - wanted.length}`);
    if (!apply && !remove) { console.log(JSON.stringify(wanted, null, 2).replaceAll(liveCheck ?? "\u0000", "<UGC_LIVE_CHECK_TOKEN>")); continue; }
    await api("PUT", `/rulesets/phases/${phase}/entrypoint`, { rules });
    console.log(`  written (${rules.length} rules)`);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch(error => { console.error(error.message); process.exit(1); });
