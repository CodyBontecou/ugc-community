# Scrapers and scanners

The board is meant to be read by machines: `/api/v1`, `/mcp`, `jobs.rss`, sitemaps and JobPosting markup are how listings reach Google Jobs and AI search. So the defenses don't hide listings. They protect what is private, stop requests that only cost us, and keep crawling at a rate a person could reach.

## What is private, and stays out of every page and API

- **Application emails** (`board_jobs.application_email`) are read only on the server (`lib/job-board/applications.ts`). The apply form, job pages, API, MCP and RSS never contain them. A copied quick-apply listing can only be applied to through ugc.community.
- **Contact emails** are shown to reviewers only.
- **Creator profiles** (`/ugc-creators/*`) carry what the creator chose to publish: name, bio, niches, the location they entered and their social links. No email or phone. Checked on all 22 public profiles on 2026-12-20.
- **Applying** needs a session and has a daily limit; `/go/` click counts are limited per IP.

## Edge rules (Cloudflare, ugc.community zone, Free plan)

`scripts/cloudflare-edge-rules.mjs` holds the rules and writes them. It only touches rules whose `ref` starts with `ugc-`.

| Phase | Rule | What it does |
| --- | --- | --- |
| Custom rules | `ugc-skip-rate-limit` | Verified bots (`cf.client.bot`: Googlebot, Bingbot, ...) and requests with our `x-ugc-live-check` header skip the page rate limit. |
| Custom rules | `ugc-block-probes` | Blocks paths nothing on the site serves and scanners ask for: dot-paths other than `/.well-known/`, `.php`, `/wp-`, and secret/backup endings (`.env`, `.sql`, `.key`, `.yml`, ...). `scripts/cloudflare-edge-rules.test.mjs` checks every app route and public file is left alone. |
| Custom rules | `ugc-challenge-scrapers` | Managed challenge for the exact user agents in `lib/analytics/scraper-user-agents.mjs` (not verified bots; not `/api/`, `/mcp`, `/.well-known/`). The analytics collector drops the same user agents, so whatever gets through isn't counted as visitors. |
| Rate limiting | `ugc-page-rate-limit` | More than 20 requests to `/`, `/jobs*`, `/ugc-jobs*`, `/ugc-creators*`, `/companies*`, `/creators*` or `/collabs*` in 10 s from one IP: blocked for 10 s. The API and MCP keep their own limit (120 a minute, `lib/public-api/http.ts`). |

```sh
node scripts/cloudflare-edge-rules.mjs            # dry run
CLOUDFLARE_ZONE_TOKEN=... UGC_LIVE_CHECK_TOKEN=... node scripts/cloudflare-edge-rules.mjs --apply
CLOUDFLARE_ZONE_TOKEN=... node scripts/cloudflare-edge-rules.mjs --remove   # rollback
```

- `CLOUDFLARE_ZONE_TOKEN`: an API token with **Zone → WAF → Edit** on ugc.community. Wrangler's OAuth login can only read zones, and the deploy token (`CLOUDFLARE_API_TOKEN`) is for Workers and D1.
- `UGC_LIVE_CHECK_TOKEN`: a random value, also stored as the GitHub Actions secret of the same name. The Deploy workflow passes it to the live checks; `scripts/verify-sitemap.mjs` sends it as `x-ugc-live-check`, because its crawl (about 160 pages in a few seconds) is far over the page limit, and a failed live check rolls the deploy back. Without the token the script waits out a 429 and retries instead. Rotate: new value in the secret, then `--apply`.
- Staging runs on workers.dev, outside the zone, so these rules can't be tried there. Roll back with `--remove`.

## Decided against (2026-12-20)

- **Bot Fight Mode.** On the Free plan no rule can skip it, so it would challenge the API, MCP and RSS clients the board is built for, AI assistants fetching for users (ChatGPT-User, OAI-SearchBot) and our own live checks.
- **Cloudflare "Block AI bots".** The training crawlers `robots.txt` disallows already obey it: in 2026-12-17..20, Bytespider fetched only `robots.txt` and GPTBot, ClaudeBot, CCBot and the rest sent nothing.
- **Hiding listings behind sign-in.** It would cost Google Jobs and AI search reach and not stop a determined scraper.

## Measuring

`node scripts/measure-bot-traffic.mjs [--days 4] [--end <ISO time>]` reads Cloudflare's sampled analytics and writes `.perf/bot-traffic-*.json` (gitignored; it has client IPs). It reports probe requests, requests blocked at the edge, and the busiest IP-minutes on page paths.

Baseline, 2026-12-17 to 12-21 (sampled), before the rules:

- 60,167 requests; 4,617 answered 404, of which 2,891 (63%) were scanner probes. One scanner on Google Cloud sent up to 1,685 a minute, all reaching the Worker.
- 127 blocked at the edge (Cloudflare's free managed rules), none by our rules.
- Busiest IP-minutes on page paths: a crawler with a generic "Android 10; K" user agent walking `/jobs` and every `/ugc-jobs/*` tag at 164 a minute; ShapBot at 110 a minute; our own `verify-sitemap` (Googlebot user agent, from the Mac mini) at about 100 a minute after each deploy. The busiest ordinary visitor: 29 a minute.

## Proxy-pool scraper of the creator directory (2026-12-21)

From 2026-12-18, creator-profile "visitors" went from 10-18 a day to 52-64: every one a single page, desktop, "direct", under 5 s, no click. Cloudflare's logs showed a scraper of `/ugc-creators` (the list and ~18 listed profiles, top of the list most) through a rotating proxy pool: one IP per request, from GTT, Oxylabs and its code200/Bite networks, Datacamp, M247, Web2Objects, Ace Data Centers, Leaseweb and others. The ASN list in `lib/analytics/model.ts` can't follow a pool that wide, and the per-IP rate limit never sees more than one request per IP. Two user agents, same pool:

- Windows Chrome 152: loads whole pages, images and our script, so it was counted in analytics. 78-121 creator-page requests a day from 12-18 (9-27 before).
- Mac Chrome 142: HTML only, never in analytics. 75-194 a day, already before 12-18.

Real visitors ran Chrome 154-159 in the same days. The two exact strings are challenged at the edge and dropped by the collector (`ugc-challenge-scrapers`, `isScraperUserAgent`). The operator behind the pool is unknown. If the scraper changes its user agent, the numbers below come back: measure again before adding strings.

Baseline before the rule (sampled, per day, 2026-12-18..21): creator-profile analytics sessions 52-64; Chrome 152 requests to `/ugc-creators*` 78-121; Chrome 142 requests 123-194; challenged 0.
