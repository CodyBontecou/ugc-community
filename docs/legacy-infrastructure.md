# Retired creator-program infrastructure

Issue: [#6](https://github.com/CodyBontecou/ugc-community/issues/6). Inventory started October 25, 2026. Retired December 2026.

## What was retired

The creator program ran on infrastructure separate from the job board:

- **Neon Postgres** (`DATABASE_URL`, Drizzle `pg` schema in `lib/db`): accounts (better-auth), creator profiles, portfolio generations, media, posts, hashtag mentions, milestones, saved creators, content jobs and hooks, invites, waitlist, contact submissions and portfolio views.
- **Vercel Blob** (`BLOB_READ_WRITE_TOKEN`): hosted portfolio files and video thumbnails.
- **Hosted portfolios** at `<creator>.ugc.community`, served from Blob by `/api/portfolio-serve`, with view tracking, a contact form, a nightly view cleanup cron and `/api/admin/register-creator` for creator repositories' deploy workflows.
- **Inngest worker on Fly** (`ugc-community-worker`, already absent from the Fly account in October 2026): portfolio generation (Anthropic, Replicate) and video processing.
- Hashtag monitoring (Apify, then Scrape Creators), the creator directory and milestones.

## What replaced it

- Accounts (better-auth `users`, `sessions`, `accounts`, `verifications`) live in the `JOB_BOARD` D1 database (`migrations/job-board/0007_auth.sql`), which started empty: everyone signs up again. Job-board rows created before the cutover (6 quick-apply profiles and 23 submitted jobs, none live, no applications) still hold the old Neon user ids. A submitted job returns to its owner when they sign in with a verified email matching its contact email (`lib/job-board/relink.ts`, run on every sign-in); only jobs whose owner account no longer exists move. The 6 profiles store no email and the Neon accounts that mapped their ids are gone (unreachable on December 4, 2026), so those creators make a new profile.
- Portfolio subdomains redirect (301) to `https://ugc.community/`.
- Quick-apply creator profiles in D1 (`board_creator_profiles`) are the current creator profile.

## Data

Nothing was archived or migrated. On December 4, 2026 the owner decided the Neon accounts and creator-program data had no value worth keeping, which settles the retention question in issue #6. Neon and Vercel Blob are wiped rather than archived.

## Clean-up

Done on December 4, 2026: the D1 deploy was verified on production (magic-link sign-up, dashboard, admin), Google sign-in may create accounts again (#26), the Worker secrets `DATABASE_URL`, `BLOB_READ_WRITE_TOKEN`, `CRON_SECRET`, `CREATOR_REGISTRATION_SECRET`, `INNGEST_EVENT_KEY`, `INNGEST_SIGNING_KEY`, `ANTHROPIC_API_KEY`, `REPLICATE_API_TOKEN`, `APIFY_API_TOKEN`, `APIFY_WEBHOOK_SECRET` and `SCRAPE_CREATORS_API_KEY` were deleted, and so was the GitHub secret `FLY_API_TOKEN`. The unused `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `GITHUB_SERVICE_TOKEN`, `GITHUB_SERVICE_USERNAME`, `RESEND_API_KEY`, `FROM_EMAIL` and `FROM_NAME` followed (email goes through the `EMAIL` binding). The `*.ugc.community` CNAME to Vercel was removed from Cloudflare DNS, so portfolio subdomains no longer resolve.

Left for the owner:

1. Delete the Neon project and the Vercel Blob store.
2. Revoke the provider keys themselves (Anthropic, Replicate, Apify, Scrape Creators, Inngest, Fly, Resend, the GitHub token and OAuth app) where nothing else uses them; deleting a Worker secret does not revoke the key.
