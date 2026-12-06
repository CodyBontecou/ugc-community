# ugc.community

A UGC job board of reviewed brand-posted jobs, with reusable creator profiles and email applications.

## Main flows

- `/jobs`: search published opportunities by keyword, source, and compensation.
- `/post-job`: submit a brief for review.
- `/apply-profile`: create or edit a quick-apply profile and work links.
- `/dashboard`: manage your job search and view email application history.
- `/dashboard/admin/opportunities`: review brand listings.
- `/docs`: public REST API, MCP, and CLI documentation.

The app runs on Next.js and Cloudflare Workers through OpenNext. Cloudflare D1 stores job-board records and accounts (better-auth: users, sessions, accounts and verifications in the `JOB_BOARD` database).

## Featured listings (paid)

Posting stays free. A brand can pay to pin its own direct listing above the feed for 14 days with a Featured badge, from the post-job success screen or `/dashboard/postings`.

Pricing is dynamic, like Remote OK's: $99 when no spot is taken, +$25 for each listing holding a spot (featured now, or paid and in review), capped at $299. The price never drops below the most any listing holding a spot paid, so while a $249 listing is live the next one costs at least $249. Featured listings rank by payment time, newest first, then the rest of the feed by publication date. `GET /api/job-board/featured` returns the live price; checkout sets the price on the server and locks it. The amount paid is stored in `featured_amount_cents`. Tune the ladder in `lib/job-board/featured-terms.ts`.

- Checkout: `POST /api/job-board/featured` creates a Stripe Checkout Session (no Stripe SDK; plain `fetch`).
- Payment: `POST /api/stripe/webhook` verifies the signature and records it on `board_jobs` (migration `0006_featured_listings.sql`). Payment never publishes anything; review still decides.
- The 14 days start when the listing is published, so paying during review loses nothing.
- Refunds follow a person's decision: rejecting a paid listing in admin review refunds it, immediately from the admin route, with the 10-minute cron retrying failures. The review agent can't reject or close a paid listing; it flags it for manual review instead. A payment that lands for a rejected/closed listing, or a second payment for the same listing, is refunded by the webhook.

Setup: `wrangler secret put STRIPE_SECRET_KEY`, add a webhook endpoint `https://ugc.community/api/stripe/webhook` for `checkout.session.completed` and `checkout.session.async_payment_succeeded`, then `wrangler secret put STRIPE_WEBHOOK_SECRET`, and apply the migration with `pnpm db:jobs:migrate`. Without the keys the button reports that featuring isn't available yet.

## Development

Use the pnpm version declared in `package.json`.

```sh
pnpm install
pnpm dev --webpack
```

Authentication needs the configured account database and auth settings. Job-board pages also need their Cloudflare bindings; a plain Next.js dev server can show unavailable states when bindings are absent. Keep local credentials out of Git.

## Checks

```sh
pnpm lint
pnpm build
pnpm test:job-board
pnpm test:public-api
pnpm test:agent-content
```

The job-board tests use local Miniflare databases and cover profiles, application isolation, sending retries, listing review, imports, and retired creator-program endpoints. Public-interface tests cover REST, MCP, and the CLI.

## Deployment

```sh
pnpm deploy
```

This builds for Cloudflare, deploys the Worker and assets, and submits recent sitemap URLs to IndexNow when its CLI is installed. Worker bindings and routes live in `wrangler.jsonc`. Scheduled work imports job sources and performs retention housekeeping.

## Retired creator program

Milestones, rewards, posting quotas, generated portfolio onboarding, campaign tracking, and media management are retired. Their private endpoints return HTTP 410; old dashboard pages redirect to the current job-board tools. Existing files and database records are preserved. External portfolio and social links remain supported in creator profiles.

The Fly/Inngest worker is retired (see `docs/legacy-infrastructure.md`). External-service and archived-data cleanup is tracked in [issue #6](https://github.com/CodyBontecou/ugc-community/issues/6).
