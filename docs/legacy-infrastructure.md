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

- Accounts (better-auth `users`, `sessions`, `accounts`, `verifications`) moved to the `JOB_BOARD` D1 database (`migrations/job-board/0007_auth.sql`). User ids were kept, so job-board rows that refer to them still match. Only the columns the job board uses were carried over: the better-auth fields, `username`, `display_name`, `bio`, `website_url`, `role`, `status` and its change audit.
- Portfolio subdomains redirect (301) to `https://ugc.community/`.
- Quick-apply creator profiles in D1 (`board_creator_profiles`) are the current creator profile.

## Archive

Before anything was removed, the whole Neon database (`pg_dump`, custom format) and every Vercel Blob object were copied to the private R2 bucket `ugc-community-legacy-archive`, with checksums and a README. Restore the database with `pg_restore` into any Postgres 16+ instance. Retention of that archive is a separate decision; see issue #6.

## Remaining clean-up

After the cutover has run without problems for about two weeks:

1. Cancel the Neon project and the Vercel Blob store.
2. Delete the Worker secrets `DATABASE_URL`, `BLOB_READ_WRITE_TOKEN`, `CRON_SECRET`, `CREATOR_REGISTRATION_SECRET`, `INNGEST_EVENT_KEY`, `INNGEST_SIGNING_KEY`, `ANTHROPIC_API_KEY`, `REPLICATE_API_TOKEN`, `APIFY_API_TOKEN`, `APIFY_WEBHOOK_SECRET` and `SCRAPE_CREATORS_API_KEY`, and the GitHub secret `FLY_API_TOKEN`. Revoke the provider keys themselves where nothing else uses them; deleting a Worker secret does not revoke the key.
3. Remove the wildcard `*.ugc.community` route only if the redirect is no longer wanted.
