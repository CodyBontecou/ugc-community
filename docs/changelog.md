# Changelog

What changed on ugc.community, written for the people who use it: one entry a week with a **For creators** and a
**For brands** half. Shown at `/changelog` (a tab per audience) and sent once a month to the existing email lists.

## Where entries come from

- One markdown file a week in `content/changelog/<monday>.md`. Format and writing rules: `content/changelog/README.md`.
- **Drafted automatically, approved by hand.** The agents-cron task `ugc-changelog-draft` (Mondays 09:00 on the
  Mac mini; files in `~/dev/ugc-metrics/changelog/`) reads the PRs merged into main the week before, writes that
  week's file in a fresh worktree, and opens a PR `Changelog: week of <monday>`. Nothing is published until the owner
  merges it. A week with nothing user-facing gets no file and no PR. Kill switch: create `~/dev/ugc-metrics/changelog/PAUSE`.
- The files are bundled into `content/changelog.generated.json` before every build (`pnpm changelog:generate`, run by
  `pnpm build`), because Workers can't read files at runtime. The generator parses every file with
  `lib/changelog/parse.ts` and fails the build on anything the page or email can't render: only bullet lists,
  `**bold**` titles, `[links](/path)` (site paths or https) and `code`.

## The monthly email

`lib/changelog/index.ts`, sent from the 10-minute cron in `cloudflare-worker.ts` on the plumbing of the Monday emails
(`sendEditionBatch` in `lib/email-list/digest.ts`, see `docs/email-lists.md`):

- **When:** the first Thursday of each month, 14:00 UTC, for 24 hours. It covers the weeks whose Monday falls in the
  previous calendar month. Thursday keeps it away from the Monday emails.
- **Who:** confirmed subscribers of the existing lists. The `jobs` list (creators) gets the creator entries; the
  `creators` list (brands) gets the brand entries. A list with no entries that month gets nothing.
- **Once per person:** recorded in `email_sends` with the edition `changelog-<YYYY-MM>`, so it never collides with a
  Monday edition. Same `List-Unsubscribe` one-click header, footer and `EMAIL_POSTAL_ADDRESS` requirement.
- **Consent:** sign-up forms, confirmation emails, email preferences and the Privacy page say each list also gets a
  short monthly what's-new note.
- **Preview:** `/dashboard/admin/email` → Monthly changelog shows what each list will get, with HTML and plain-text
  previews (`/api/admin/email/preview?kind=changelog&list=jobs|creators`).
