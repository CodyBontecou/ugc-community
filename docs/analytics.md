# Product analytics

The admin report lives at `/dashboard/admin/analytics`. Admin access uses the existing `ADMIN_EMAILS` allowlist, with a separate authorization check on JSON and CSV exports at `/api/analytics/report`. Supported rolling windows are the last 24 hours (`?days=1`) and 7, 30, and 90 days, with an equal previous-period comparison. The 24-hour view charts clock hours instead of days; clicks sent to brand sites are stored per day, so there they cover all of yesterday and today. Poster and creator reports don't offer 24 hours. Daily charts use America/Puerto_Rico (UTC−4); boundary days are partial.

## Live tab

`/dashboard/admin/live` is the browser version of the Rex view (`pnpm live`, palette "ugc: Live"): today against yesterday up to the same time, visitors by hour, sources, devices and top pages, postings to review, sent applications and apply clicks (last 48 h, each click with its visit's trail), live postings, today's visitors with their trails, and sign-ups. Both read the same snapshot (`lib/analytics/live-snapshot.mjs`): the page through one D1 batch via `/api/analytics/live/snapshot` (admin-only; it carries sign-up emails), the Rex view through `wrangler d1 execute`. The page re-reads every 15 s while the tab is visible, marks rows that are new since it was opened with ✦ and lists them under "What changed". Its days are Puerto Rico days; the Rex view uses the Mac's clock. Brand outreach stays in Rex only, because it reads files on the Mac mini.

## Collection and privacy

First-party telemetry is stored in the existing `JOB_BOARD` D1 database, independently of the legacy portfolio/Postgres statistics. Install `migrations/job-board/0004_behavior_analytics.sql` before releasing the app. The existing `pnpm db:jobs:migrate` command applies pending production migrations. The public collector returns 503 if storage or production rate limiting is unavailable. Business actions still succeed if recording their outcome fails.

Analytics is opt-in for visitors in the EEA, the UK and Switzerland, and on by default everywhere else (since 2026-12-05; before that it was opt-in for everyone, and almost no visitors opted in).

- Public pages are cached for everyone, so the browser asks `GET /api/analytics/region` once per tab. It reads the country from `CF-IPCountry` (or `request.cf.country`) and answers `{ "rule": "opt-in" | "opt-out" }`; the country is not stored or returned. The answer is kept in session storage (`ugc.analytics.region`). Until it arrives, nothing is measured and no prompt is shown; a failed lookup means opt-in.
- `OPT_IN_COUNTRIES` in `lib/analytics/browser.ts` lists the opt-in countries. Unknown, Tor (`T1`) and unassigned (`XX`) countries are opt-in.
- The prompt only appears in opt-in regions. `ugc.analytics.consent` in local storage remembers an explicit choice, which wins everywhere: "denied" (No thanks, from the Privacy page's Analytics preferences) turns default-on analytics off. Do Not Track and Global Privacy Control turn analytics off in every region.
- Each batch says why it was sent: `consent: "explicit"` (Allow analytics) or `"default"`. Pages cached before this change send `true`, meaning explicit. The collector drops `"default"` batches from opt-in or unknown countries, so a wrong client answer cannot store them.
- Experiments (`docs/experiments.md`) enroll every visitor analytics measures: explicit Allow anywhere, and default-on outside opt-in regions (owner decision 2026-12-09; until then only explicit Allow). Never with Do Not Track or Global Privacy Control. While an experiment runs, the public Worker sets a one-day `ugc_region=opt-out` cookie in default-on regions so the head script can assign on the first page. The consented D1 pipeline receives only allowlisted route templates, with query strings and fragments removed. The unsupported Vercel script is not loaded on Cloudflare. The old AI-referral logging endpoint returns 410; referral measurement now uses the same consented pipeline.

An anonymous session cookie (`ugc_analytics_session`) expires after 30 minutes without measured activity. It uses Path=/, SameSite=Lax, and Secure on HTTPS. It has no account ID and does not identify a person across devices. Session storage preserves a coarse first-referrer category within the tab; no full referrer is sent. Device groups use viewport width. Query strings, search text, form fields, email addresses, account IDs, private share IDs, and raw IP addresses are excluded. The edge limiter uses an IP-derived request key without writing it to the event table or application logs.

Events are retained for 90 days. The existing daily authenticated `/api/cron/cleanup-views` task prunes them alongside legacy view deduplication. Monitor this cron for failures. Withdrawing consent stops future collection and removes the anonymous session cookie; previously recorded anonymous events expire through retention.

## Events

| Event | Meaning |
| --- | --- |
| `page_view` | Initial visit or client route/query navigation to an allowlisted page |
| `page_engagement` | Focused, visible page time, emitted every 15 seconds and on departure |
| `scroll_depth` | First reach of 25%, 50%, 75%, or 100% of document height per navigation |
| `job_search` | Filtered results view, including query presence, allowlisted pay filter, and page number; no search terms (a source filter was sent until 2026-12-04) |
| `job_impression` | At least 50% of a listing summary visible continuously for one second in a visible, focused tab |
| `job_brief_open` | Native disclosure opened, or legacy brief control expanded |
| `apply_click` | Apply link clicked, with public job ID and email/external destination category |
| `source_click` | Original source opened separately from applying (no longer sent since 2026-12-04: listings have no source link) |
| `navigation_click` | Internal navigation to a coarse destination category |
| `form_start` | First focus within a recognized form per navigation |
| `form_submit` | Browser submit event; this is an attempt, not a completed conversion |
| `form_error` | Native validation failure or inline form alert; no field values or error text |
| `creator_profile_view` | A public creator page opened: `creator` (the public slug from the URL) and `creatorPage` (`profile`, `kit` or `availability`). Not sent when the signed-in creator views their own page |
| `profile_draft` | Creator generated a profile draft |
| `application_preview` | Creator advanced to the application preview |
| `profile_saved` | Server confirmed a profile save |
| `application_sent` | Server confirmed provider acceptance, deduplicated by application ID |
| `job_submitted` | Server saved a direct job for review, deduplicated by job ID |
| `applicants_viewed` | A listing's poster first opened its applicant inbox with new applications in it (`jobId`); docs/job-board.md, "Applicant inbox" |
| `applicant_status_set` | The brand labelled an application, in the inbox or from the application email's buttons (`/applicant-status`) (`jobId`, `applicantStatus`) |

Browser event batches are strict allowlists, capped at 20 events / 24 KB. No arbitrary event names or properties are accepted; clients cannot submit server outcome names. Events carry random IDs so retries are idempotent. Collection requires a trusted Origin, matching session cookie, no privacy signal, and, for default-on batches, a country outside the opt-in list. Known bot user agents are ignored. A browser signed in as staff is not counted either: an admin (`ADMIN_EMAILS`), or since 2026-12-18 a plus-address alias of an admin's email such as the QA account (`isStaff` in `lib/admin`; aliases never get admin access). For staff, its batches are not stored and the events its analytics session already recorded (pages seen before signing in) are deleted, so the team's own visits stay out of every report. Before 2026-12-18 the QA account's visits (QA of the dashboard, postings and post-job pages) were counted. Only requests with a sign-in cookie pay for the session lookup; a failed lookup counts the batch. Visits recorded before 2026-12-10 still include admin browsing, and the owner browsing signed out is still counted. Production requires the Cloudflare IP header and the existing edge rate limiter (separate `analytics:` key namespace).

**Dashboard polling.** Some brands run a signed-in browser on a timer that reloads `/dashboard/postings` to look for new applicants; from 2026-12-25 to 12-27 that was about 35% of all sessions. The collector therefore ignores passive events on `/dashboard`, `/dashboard/postings` and `/dashboard/postings/:id/applicants` (`page_view`, `web_vital`, `scroll_depth`, `page_engagement`; `isDashboardPolling` in `lib/analytics/model.ts`). The first and last were added on 2026-12-28, when the same kind of browser moved to them (64 of 211 sessions that day only did this). Clicks, offers, other pages and arrivals from our emails still count, and a poster opening an inbox with new applications is still recorded on the server (`applicants_viewed`). Stored sessions from 2026-12-21 on that only did this were deleted on 2026-12-27, so a brand that only glances at the page is not in reports. Don't compare these pages' views, or total sessions, across 2026-12-27 or 12-28.

**Featured offer funnel (since 2026-12-18).** `feature_offer_view` (browser): a poster had the Featured/Boost offer, or the renew offer, for one listing in front of them, once per listing per page; the path says where (`/post-job` success screen, `/dashboard/postings`, or the applicants page). Since the offer moved onto the listing report, the postings overview and the applicants page (2026-12-29), those count it once half of it has been on screen, without a click, so views from the dashboard are not comparable with earlier ones. `feature_offer_click` (browser): they pressed its checkout button. `featured_checkout` (server, since 2026-12-14): Stripe Checkout opened. A payment is `featured_paid_at` on the listing. All carry `jobId` and `renew`; the click and checkout also `boost`. For a link-only listing the click and checkout also carry `inbox` (since 2026-12-21): whether the poster kept the switch that moves applications to their inbox (`docs/job-board.md`, Homepage and Featured placement). Funnel: `SELECT name, COUNT(DISTINCT json_extract(properties,'$.jobId')) FROM analytics_events WHERE name IN ('feature_offer_view','feature_offer_click','featured_checkout') GROUP BY name`. On the job form there is no listing yet, so the choice isn't a view: a job submitted with Featured chosen sends `feature_offer_click` with `onForm: true`, and `job_submitted` is the number to hold it against. Watch "Started job form" to "Job saved for review" for whether the price puts brands off posting.

Collection is best effort. A bounded in-memory queue flushes periodically and uses beacons on departures. Failures use backoff and do not affect navigation or business actions. Client occurrence times are clamped to the preceding five minutes to handle beacon arrival order without allowing arbitrary historical data. Server timestamps govern reporting windows and retention.

## Server-counted apply clicks

Outbound Apply buttons (job page, feed card, the apply page's "Continue to their site", and `site-content.md`) link to `/go/<jobId>`. That route (`app/go/[jobId]/route.ts`, `lib/job-board/apply-clicks.ts`) adds one to `board_apply_clicks` (job, local day, count; migration `0022_apply_clicks.sql`) and redirects with a 302 to the brand's link with our utm tags (`applyLink`). Listings that aren't live redirect to their `/jobs/<id>` page and aren't counted.

- It stores nothing about the visitor: no cookie, IP, user agent or session. So it counts every person, including opt-in regions, privacy signals and blockers, where the browser `apply_click` event does not.
- Not counted (the redirect still happens): HEAD requests, prefetch/prerender, empty user agents and known bots, unfurlers and HTTP libraries (`AUTOMATED` in `apply-clicks.ts`), and requests over the edge rate limit (`go:<ip>` key, not stored). `/go/` is disallowed in robots.txt and sends `X-Robots-Tag: noindex`.
- Counts are per local day (UTC-4), so report windows cover whole days. Rows are aggregate and are kept; they are not pruned with the 90-day event retention.
- Reports: "Sent to your site" on the poster analytics page, "Sent to brand sites" and a "Sent to site" column in the admin report. The poster dashboard's "Apply clicks" shows the larger of the browser and server counts, because email apply clicks only appear in the browser count.
- `/api/v1` keeps returning the brand's own `applicationUrl`.

## Apply funnel

`node scripts/measure-apply-funnel.mjs [--since YYYY-MM-DD] [--until YYYY-MM-DD] [--staging]` reads production D1 (read-only) and saves a summary to `.perf/apply-funnel-<time>.json`. Use it for before/after numbers on any change to how creators apply. It reports:

- Supply: listings that went live in the window, and the share that take quick apply (an application email). This is the number the post-job default is meant to move.
- Per apply mode, for listings live in the window: sent quick-apply applications and server-counted clicks to the brand's own page (both complete counts), per listing. A click is not an application: completions on brands' sites are unknown.
- The quick-apply funnel in sessions: Apply clicked → apply page → form started → preview → sent. Steps before sending are browser events from consenting visitors only; `application_sent` and the signed-out draft outcomes (`application_draft_saved`, `application_confirmed`) are server outcomes and count everyone, so later steps can exceed earlier ones.
- Applicant inbox engagement, once the inbox columns exist: listings whose poster opened their applicants within 3 days, and applications given a status (`setFromEmail`: with the buttons in the application email). Labelling from the email counts as seen, so since those buttons "opened within 3 days" means opened or labelled.

Baseline, 2026-12-06 to 2026-12-17: 19 new listings, 5 with quick apply (26%). 9 quick-apply listings got 15 applications (1.7 per listing); 19 own-page listings got 286 clicks to the brand's site (15.1 per listing). Quick-apply funnel: 31 Apply-click sessions → 19 apply page → 13 form starts → 16 previews → 15 sent.

## Creator profile views

Since 2026-12-08 the public creator pages (`/ugc-creators/<slug>`, `/kit`, `/availability`) and the `/ugc-creators` directory are on the route allowlist, as templates (`/ugc-creators/:slug`, ...). Each public creator page also sends `creator_profile_view` with the creator's public slug. The slug is already in the page URL and never changes once set (`public_slug` is only filled when empty), so it identifies the creator without storing an account ID. When the signed-in viewer is that creator, the page renders `data-analytics-own-profile` (`components/analytics/own-profile-marker.tsx`) and the view is not sent. Admins' visits still count.

- `lib/analytics/creator-views.ts`: `creatorViewReport(db, slug, days)` gives one creator's views, visitors (anonymous sessions), views per page, daily views and sources, against the previous period. `topCreatorProfiles` feeds the "Creator profiles" table in the admin report and its CSV.
- **Creator analytics** (`/dashboard/analytics`, `lib/analytics/creator-report.ts`, `components/analytics/creator-report.tsx`): a listed creator sees their own report for 7, 30 or 90 days, with applications sent (and how many the brand opened, see [Seen by the brand](job-board.md#applicant-inbox)) and brand invites. The dashboard shows the last 30 days as a card. Everything is read for the signed-in account; there is no way to ask for another creator. Hidden profiles only get a prompt to list themselves (owner decision 2026-12-29), and nothing says who looked.
- View comparisons ("up 38%") only show when the whole previous period was counted (from 2026-12-08) and is still kept (90 days), so 90 days never has one. A period that starts before 2026-12-08 says when counting started.
- Index: `analytics_events_creator_time` (migration `0035_creator_profile_views.sql`).
- Same limits as every browser event: only visitors with analytics on, no bots, and kept for 90 days. A view total that lasts longer needs a daily rollup kept outside `analytics_events`, like `board_apply_clicks`.
- Share links (`/creator-profile/<shareId>`, sent with applications) are not counted per creator: their page views stay on the `/creator-profile/:id` template so share IDs are never stored.

## Interpreting reports

- Traffic sources are coarse labels from the first browser event: `direct`, `internal`, the AI assistants, `google`, `bing`, `social`, `email` and `other`. Our own links are labeled by their `utm_source` even when a referrer exists: `email` (Monday emails, job alerts; also `utm_medium=email`) and the social channels (`discord`, `telegram`, `bluesky`, `x`). Without that, email clicks read as `direct`, and Gmail on the web as `google`. Referrers from webmail hosts count as `email`; Discord, Telegram, Bluesky, Threads, Pinterest and `t.co` count as `social`. Sessions recorded before 2026-12-06 used the older rules.
- A session is engaged when it has at least 10 seconds of visible time in total, or opens a brief, clicks apply, searches, follows an internal link, starts a form, drafts a profile or previews an application (`ENGAGEMENT_EVENTS` in `lib/analytics/report.ts`). Every visit sends a `page_engagement` ping on departure, so before 2026-12-06 "engaged" counted nearly every session, audits and script-running crawlers included. Traffic sources and devices show engaged sessions next to sessions. A visit from email also needs 2 seconds of focus or a click, because mail scanners open job links (since 2026-12-26, applied to older data too).
- Sessions count distinct anonymous IDs with browser events. They are not unique users. Server-only outcomes do not fabricate browser sessions or device/referral dimensions.
- First browser event within the selected window determines referral/device attribution. Sessions beginning before the window may therefore have partial attribution. Daily session counts can include a session on multiple dates.
- Funnels require each preceding stage in order in the same session. They cover overall session journeys across listings, rather than requiring every action to concern the same job. Direct apply clicks without brief opens remain in click totals but not the browse funnel's final stage.
- A job application click is intent. External website completion is unknown. An email send means provider acceptance, not inbox delivery, a qualified application, an employer reply, or a hire.
- Profiles saved counts saves, including edits. It is not a count of newly registered creators.
- Data before 2026-12-05 is opt-in only and covers a tiny share of visitors; compare periods across that date with care. Opt-in regions, refusals, privacy signals, blockers, authentication redirects, network errors, and unavailable storage reduce coverage. There is no historical backfill and no credible before/after conversion comparison until enough data has accumulated.
- CSV exports contain aggregate rows only and escape formula prefixes. JSON includes the complete aggregate report. Reports contain no per-person timelines.

## Verification and rollout

Run `pnpm test:analytics`, `pnpm test:job-board`, `pnpm test:public-api`, `pnpm exec tsc --noEmit`, `pnpm lint`, and `pnpm build`.

Before deployment, apply the D1 migration, deploy the app, and verify that no analytics requests occur before the region answer, that an opt-in country shows the prompt and sends nothing before Allow analytics, and that a default-on country sends `consent: "default"` batches without a prompt. Then check brief opens, external/email apply clicks, searches on both `/` and `/jobs`, profile saves, and a controlled application. Check decline/withdrawal, browser privacy signals, export authentication, and cleanup. Do not submit real applications merely to validate analytics. Follow-up is tracked in `.pi/todos/ana00001.md`.

## Job poster analytics

Any active signed-in account can open `/dashboard/postings` from the dashboard menu, dashboard home, or post-job page. It lists jobs submitted from that account, with review/publication status, brief opens, apply clicks, consented email sends, and anonymous interacting sessions. Select a listing to view only its activity. Reports offer 7/30/90-day windows, previous-period comparisons, daily totals, source/device breakdowns, and an aggregate JSON download.

`/api/analytics/postings` derives account scope from the authenticated session and checks current account status. Every report query joins events to direct jobs whose `submitter_user_id` matches that account. Supplying a different user ID, sharing a submission email, being an administrator, or knowing another job's ID does not grant access. An unowned/nonexistent selected job returns the same 404. Response caching is private/no-store with Vary: Cookie. No applicant information, raw session IDs, private submission emails, or internal review notes are returned.

A single listing's page (`?job=<id>`, `ListingView` in `components/analytics/posting-report.tsx`, redesigned 2026-12-29) reads as a path: saw it in the feed, opened the brief, clicked apply, then applied, or went to the brand's site when the listing has no quick apply (`ownSite`). The two percentages count sessions that saw it in the feed and then acted (`lib/analytics/conversions.ts`), so they can differ from the totals above them; the last step counts everyone and has no percentage. Next to it are the applicants by label, whatever the period. "Your usual" is the account's other listings in the same period, weighted by views, with saves averaged per listing that had views. It only shows once those listings have 20 feed views between them (`USUAL_MIN_VIEWS`). Under the chart sits the Featured offer, which quotes that chart (`docs/job-board.md`, "Where Featured is offered").

Inventory is paginated at 20 jobs. Pending, rejected, closed, and zero-activity jobs remain visible to their owner. Summary metrics cover the complete selected scope rather than only the visible page. Listing impressions measure actual visibility of each listing summary. A repeat open/click is another event; interacting sessions deduplicate browser sessions. Email sends are consented analytics outcomes, so they can undercount actual applications. Referral/device breakdowns are drawn only from browser interactions with owned jobs.

Apply migration `0005_posting_analytics_indexes.sql` after `0004_behavior_analytics.sql` before deploying this feature. It adds indexes for account inventory and per-job event lookups. Older jobs without an associated submitting account cannot be claimed through contact email; any future ownership transfer needs a separate verified workflow.

## Production release

Analytics is deployed as of October 25, 2026. Production JOB_BOARD migrations 0004 and 0005 are applied. The initial analytics release commit `a50e9c2` was served by Cloudflare version `f209bbce-6953-4c69-977d-43e746ee789e`; prior version `2d43080b-ff58-491a-a7da-7253a184b70f` is the rollback reference. The release used a clean source archive and excluded unrelated uncommitted changes.

Production smoke checks confirmed protected report endpoints, sign-in redirects, origin checks, privacy-signal suppression, and a consented event reaching D1 exactly once across duplicate submissions. The synthetic event was removed after verification. The normal post-job authentication checks passed and IndexNow accepted 11 sitemap URLs. Signed-in owner/admin walkthroughs and observing the daily retention run remain in `ana00001`.

## Live owner-isolation verification: October 25, 2026

Two dedicated accounts were created through normal email verification using aliases of the operator's mailbox. They had distinct account IDs and sessions, but their job submissions deliberately shared the same contact email. Three test jobs were submitted through the production API and stayed in pending review: two belonging to A (one with zero activity) and one belonging to B. None appeared in the public jobs API.

| Live check | Result |
| --- | --- |
| A's report and rendered dashboard | Only A's two postings; 3 brief opens, 1 apply click, 1 anonymous interacting session |
| B's report and rendered dashboard | Only B's posting; 1 brief open, 5 apply clicks, 1 anonymous interacting session |
| 7/30/90-day windows | Correct isolated summaries, per-job counts, daily totals, referral sources and devices |
| Individual own posting | 200, one owned posting |
| Another account's posting ID | Generic 404 in both directions; browser showed a 404 page |
| Missing posting or SQL-like posting ID | Same generic 404 |
| Spoofed userId, owner and accountId query parameters | Session's own scope retained; no foreign posting returned |
| Ordinary poster requesting the sitewide admin report | 401 |
| Anonymous or tampered primary session cookie | 401 |
| JSON report download payload | Private/no-store, Vary: Cookie; no raw sessions, private submission contacts or review notes |
| Replayed event batch | Counted once |
| Zero-activity posting and extreme page/period parameters | Correct zero metrics and bounded defaults |

The test used synthetic consented collector activity rather than sending job applications. Both dashboards were inspected in the live browser. All three private postings and their ten unique analytics events were removed, their absence verified in production D1, and both accounts' server sessions revoked. Dedicated test identities remain available for future checks; no session credentials are committed.

A concurrent performance deployment (`ccb8060c-af1e-4f3f-bffd-e84377b189ad`) replaced the tested analytics release with an older snapshot during cleanup, causing missing-route 404s rather than a data leak. With the user's authorization, the performance and content chats coordinated a replacement. Version `4b5642d7-940c-41ce-8e01-a02d82c6fc41` restored analytics, and the live authentication/privacy guard passed again. Future deployments through the standard release script now run this guard as well.

Reusable checks:

- `node scripts/verify-analytics-auth.mjs` checks live route presence, anonymous access, origin rejection and DNT/GPC without creating data.
- `node scripts/verify-posting-analytics-isolation.mjs /private/path/state.json` runs authenticated isolation verification. The private state file needs a unique `analytics-<lowercase alphanumeric>` run marker and two fresh dedicated accounts, each with `label` (`a`/`b`), `email` containing the run marker, `id` and normal signed-in `cookie`. Keep it outside the repository with mode 0600. The script saves exact fixture identities as it runs.
- Add `--cleanup` to the isolation command after inspection. It validates dedicated test identities and the exact unpublished fixtures before deleting those D1 records, verifies absence, revokes their sessions and removes cookies from the private state file. It does not delete the test identities. Never point it at real employer accounts.

## Listing impressions and conversion rates

A browser records `job_impression` only after at least half of a listing summary is visible continuously for one second while the document is visible and focused. Scrolling out, hiding/blurring the tab, removing a row, leaving the route, or withdrawing consent cancels pending observation. The summary is observed rather than the expanded brief, so opening a long brief does not change the measurement target. Streamed or subsequently inserted rows are observed too. Unsupported browsers do not fabricate impressions. Tracking remains behind explicit consent and DNT/GPC suppression.

The browser emits once per listing per navigation. Poster reports deduplicate impressions by `(jobId, anonymous session)` within the selected period, so revisits and batch retries do not inflate the denominator. A visitor viewing two different jobs creates one opportunity for each job. Daily impression totals deduplicate within each calendar day; their sum can exceed the full-period count when a session crosses midnight. Raw event counts in administrator action breakdowns may include repeated navigations.

For each owned listing/session pair with a measured view, the report checks for later actions on that same listing and session in the selected window:

- View to brief rate: viewed listing sessions with a subsequent brief open / viewed listing sessions.
- View to apply-click rate: viewed listing sessions with a subsequent apply click / viewed listing sessions.
- View to email-send rate: viewed listing sessions with a subsequent server-confirmed email send / viewed listing sessions.

Each opportunity contributes at most once to each numerator. Overall rates sum opportunities and conversions across owned listings before dividing; they do not average per-job percentages. These are independent rates from a view, since creators may click Apply without opening a brief. External application completion, qualification and hiring remain unknown. Email sends indicate provider acceptance, not inbox delivery. Actions without a measured view remain in event totals but do not enter conversion numerators.

The owner API adds `impressions` to summary, per-job and daily metrics, `conversions` and `previousConversions` at report level, and `conversions` on each job. Rates are percentages rounded to one decimal, or `null` when no views were measured; the UI shows an em dash rather than inventing a zero baseline. Count fields (`impressions`, `opened`, `applied`, `sent`) explain the rates without exposing session identifiers. Previous-period comparisons use percentage-point differences.

All queries retain the direct-posting account ownership constraint. The existing analytics table and per-job index support the new event; no D1 migration is required. Views begin with the feature release. Historical clicks cannot reconstruct impressions or conversion rates. Local verification covers visibility timing/lifecycle, strict ingestion, duplicate/replayed events, chronological same-job attribution, weighted aggregates, historical missing baselines, previous periods and cross-owner isolation. A real browser fixture verified an impression after visibility and no duplicate on expansion, plus desktop and 390px report layouts.

Production verification on October 25, 2026: impression feature commit `3600b40` and consent-boundary follow-up `2c3572b` are active together on Cloudflare version `bb3e5357-0728-44f0-af6e-f42f2a294a84`. A missing listing ID was rejected with 400; a valid synthetic impression and retry both returned 204, with exactly one stored D1 row. That exact synthetic event was deleted and zero remaining rows verified. Owner/admin API authentication, dashboard sign-in redirects, foreign-origin rejection and DNT/GPC suppression passed. The staged feature production build, TypeScript and focused lint passed; 88 analytics/job-board tests passed (48 analytics tests), and the combined release repeated analytics/cache checks. Desktop and mobile previews used fixture data. The owner-isolation live runner now includes impression and conversion assertions for future authenticated regression runs; prior live two-account isolation and current D1/API isolation tests remain the access-control evidence. New impression rates start accumulating from this release; admin walkthrough, scheduled retention observation and traffic-coverage review remain tracked in `ana00001`.

## Consented browser performance

The October 25 public-page release replaces Cloudflare's duplicate injected RUM beacon with the site's consented collector. The official web-vitals library reports LCP, INP, CLS, FCP and TTFB only after opt-in, honoring DNT/GPC and withdrawal. Events contain the allowlisted route template, metric name, bounded numeric value and an anonymous metric-sample ID; no DOM attribution, complete URLs or user inputs are collected. Existing event retention and access controls apply. Admin reports and CSV exports show the 75th percentile and sample counts, using the latest observation for each session/path/sample so repeated visibility updates do not overweight one page load. CLS is unitless; other metrics use milliseconds. Coverage is limited to consented supported browsers, and INP requires interaction.

The public homepage and jobs HTML are rendered directly by the Worker using the same shared views and D1 visibility/filter functions as Next. Their browser entry handles consent and account navigation; shared activity and performance observers load after consent. Next continues serving account/application routes, RSC requests, Markdown negotiation and other pages. Public assets use content hashes and immutable cache headers. Generate them with `pnpm cf:build`; the Worker loads this generated asset manifest only for public HTML. Missing manifests fail the deployment instead of guessing asset names, and renderer tests inject fixture assets so they do not require a preceding build. Cloudflare Web Analytics RUM was disabled in Manage Site for ugc.community; edge/Worker logs and the site's consented reports remain available.

## Public Worker deployment boundary

The public homepage/jobs renderer and assets now run in `ugc-community-public` (`wrangler.public.jsonc`). Both apex and www domains point there. Requests for private/application/API/RSC/Markdown routes are forwarded unchanged through the APP service binding to `ugc-community`, which retains its existing secrets, authorization, cron jobs and storage. `pnpm deploy:worker` builds/deploys the app followed by the public Worker; keep the public domains exclusively in the public config. Build checks cap the public bundle at 1 MiB and prevent accidental Next imports. The in-app lazy-module boundary is retained for direct app-service requests, while the public service contains no Next module at all. Pink primary gradients remain unchanged.
