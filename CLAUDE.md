# UGC Community - Claude Code Instructions

## Database Management

All data lives in **Cloudflare D1**. There is no Postgres database: the old Neon database was retired and archived in December 2026 (see `docs/legacy-infrastructure.md`).

| Binding | Database | Migrations | Holds |
| --- | --- | --- | --- |
| `JOB_BOARD` | `ugc-job-board` | `migrations/job-board/` | Job board, applications, analytics, and accounts (better-auth `users`, `sessions`, `accounts`, `verifications`) |
| `CREATOR_DATABASE` | `ugc-creator-database` | `migrations/creator-database/` | Creator database |

### Accounts and sign-in

better-auth (`lib/auth/index.ts`) uses Drizzle with the `sqlite` provider on the `JOB_BOARD` binding. The schema is `lib/auth/schema.ts`; `lib/auth/db.ts` exports `authDb` for other queries on those tables. Timestamps are stored as epoch milliseconds and booleans as 0/1. Job-board rows (`board_creator_profiles.user_id`, `board_applications.user_id`, `board_jobs.submitter_user_id`) refer to `users.id`.

### Adding new fields or tables

1. Write the next migration by hand in the database's folder, e.g. `migrations/job-board/0008_descriptive_name.sql`. For auth tables, update `lib/auth/schema.ts` to match.
2. Merge it. The Deploy workflow (`.github/workflows/deploy.yml`) applies pending migrations to both production databases before it deploys the new code, so a migration must also work with the code that is live until then: add tables and columns, and drop or rename only after nothing uses them. The same holds after a failed deploy: if the upload or a live check fails, both Workers roll back to the previous version automatically (`scripts/deploy-guard.mjs`), but migrations stay applied. `pnpm db:jobs:migrate` / `pnpm db:creators:migrate` still apply them by hand. Staging is separate: `--env staging`.

### Migration naming convention

Format: `XXXX_descriptive_name.sql`, where XXXX is the zero-padded next number in that folder.

### Tests

Tests run D1 locally through Miniflare (see `lib/auth/auth.test.ts`, `lib/job-board/*.test.ts`): apply the migration files, then query the binding. `pnpm test:auth` covers sign-in on D1.
