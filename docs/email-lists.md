# Email lists

Opt-in email built from the redesign canvas (EmailCapture / EmailMessages artboards). Data is in `JOB_BOARD` (migrations `0018_email_subscribers.sql`, `0019_email_spotlights.sql`). Admin page: `/dashboard/admin/email`.

| List | Who | Sends |
| --- | --- | --- |
| `jobs` | Creators | The Monday jobs email (automatic) |
| `creators` | Brands | The Monday "creators open to work" email (automatic) |

Both lists also get the monthly changelog email (first Thursday, their audience's half of `/changelog`): see `docs/changelog.md`.

## How a sign-up works

- **Double opt-in.** A typed address gets a confirmation link (`/api/email/confirm`, valid 7 days) and nothing else until it is clicked. A signed-in account turning a list on with its own verified address skips confirmation.
- **One reminder.** A sign-up still unconfirmed a day after its confirmation email gets one reminder (`lib/email-list/confirm-reminder.ts`, 10-minute cron, migration `0049_confirm_reminder.sql`), with its own 7-day link; the first link keeps working. Never a second one, never to an address that unsubscribed from anything, and only when the confirmation email said a reminder may come: sign-ups from before 2026-12-26 were told we wouldn't write again, so they get none. Needs `EMAIL_POSTAL_ADDRESS`. Measure it with `SELECT COUNT(*), SUM(confirmed_at > confirm_reminder_sent_at) FROM email_subscribers WHERE confirm_reminder_sent_at IS NOT NULL`.
- **Limits.** At most 3 confirmation emails per address and list per 24 hours, and one a minute. A send that fails doesn't count.
- **No leaks.** A signed-out visitor always sees "Check your inbox", whether or not the address is already on the list.
- **Unsubscribe.** Every list email has a `List-Unsubscribe` one-click header (RFC 8058, `POST /api/email/unsubscribe`) and a footer link to `/email/unsubscribe?token=…`. That page changes nothing on GET (mail scanners open links) and needs no sign-in. Settings › Email preferences has toggles for signed-in members.
- **On the apply form (since 2026-12-18).** The quick-apply review step has an unticked "Email me new jobs like this every Monday" box under the consent box, hidden for accounts already on the jobs list. It subscribes only once the application is sent (`subscribeApplicant`, `lib/email-list/apply-opt-in.ts`, source `applied`): right away for a signed-in creator, and for a signed-out one when the confirm link sends their draft (`board_application_drafts.jobs_email`, migration `0047`; the link proved the address, so no separate confirmation email). A failure there never fails the application. Before it, the one-click card under the "sent" screen had produced 0 sign-ups from 15 applicants.
- **Analytics.** Server event `email_subscribed` with `placement` (feed, hero, job, guide, applied, posted, settings…), and browser `form_*` events with `form: "email"`. Never the address.

Sign-up spots: homepage/`/jobs` band and empty state (static Worker HTML, plain form post plus `lib/email-list/enhance.ts`), hero link, job detail card, the end of creator guides, after applying, after posting a job (brand list), Settings.

## The Monday emails

`lib/email-list/digest.ts`, run from the existing 10-minute cron in `cloudflare-worker.ts`, once per list:

- Window: Monday 14:00 UTC to Tuesday 14:00 UTC. Up to 50 sends per list per run until everyone has the edition. Each edition is rendered as of 14:00, so every batch is identical.
- Goes to confirmed subscribers of that list who confirmed before the window opened. `email_sends` makes each edition go out at most once per person. A rate-limited send is retried on the next run; any other failure is not.
- Sender `jobs@ugc.community` (in `allowed_sender_addresses` in `wrangler.jsonc`).
- **Requires `EMAIL_POSTAL_ADDRESS`** (a Worker variable or secret on production). CAN-SPAM needs a postal address in bulk mail, so without it nothing sends. Staging has no crons, so it never sends.
- `/dashboard/admin/email` shows subscriber counts, whether the next edition will send, HTML and plain-text previews, and past sends.

**Monday jobs (creators).** Jobs published in the 7 days before the window, plus every listing still Featured when the window opens (a Featured listing is in each Monday email during its 14 days), open now, featured first, up to 12. Skipped under 3 (`MIN_DIGEST_JOBS`).

**Creator spotlight.** Optional, one per Monday, set on the admin page: a creator from the public directory plus a short blurb, shown after the jobs with their name, photo, niches and profile link. Saving requires ticking that the creator agreed to be featured. If they leave the directory before Monday, the email goes out without it.

**Creators open to work (brands).** Creators listed in the directory who share their calendar and have an open or limited day in the 7 days from the edition (in their own time zone), soonest first, up to 12. Only what their public profile and shared calendar already show; never booked/away days or email addresses. Skipped under 3 (`MIN_DIGEST_CREATORS`). The calendar's share switch and the Privacy page say so.

## Clicks

Each email's links carry its `utm_campaign` (`EMAIL_CAMPAIGNS` in `lib/email-list/lists.ts`; add new ones there), and the landing `page_view` records it as `email`. `/dashboard/admin/email` shows visits per email and per Monday edition (the 7 days after its send), split into visits by people and visits with no activity: mail scanners run our script, so a visit needs 2 seconds of focus or a click to count (`lib/analytics/email-visits.ts`). Opens aren't tracked.

## Job alerts

Saved searches from PR #62 (`lib/job-board/alerts.ts`, table `board_alerts`, migration `0020_job_board_growth.sql`), on the same plumbing as the Monday emails:

- **Sign-up.** The feed's sign-up band (`components/email/email-signup.tsx`) turns into an alert form when a search, pay type, category or minimum pay is on (and on `/ugc-jobs/<tag>` pages), posting to `/api/job-board/alerts` with a daily/weekly choice. With no filters it stays the Monday sign-up; an alert request with no filters is put on the Monday list instead.
- **Confirmation.** Double opt-in with signed links (HMAC of the alert id, `BETTER_AUTH_SECRET`), managed at `/alerts?token=…`. A signed-in account's own address needs no confirmation.
- **Sending.** From the 10-minute cron, a batch of due alerts per run, only when a new job matches. Same sender, layout, footer and one-click `List-Unsubscribe` header (`/api/job-board/alerts/manage?token=…&action=unsubscribe`) as the Monday emails, and **held back until `EMAIL_POSTAL_ADDRESS` is set**. A rate-limited send stops the batch for the next run; any other failure marks the alert run, so a bad address isn't retried every 10 minutes.
- **Managing.** Settings › Email preferences lists a member's alerts (switch daily/weekly, stop). "Stop All Email From Us" on `/alerts` stops the address's alerts and lists; the list unsubscribe page offers to stop alerts too. Analytics: `email_subscribed` with `placement: "alert"`.

Check who's subscribed:

```sh
wrangler d1 execute JOB_BOARD --remote --command "SELECT list, status, COUNT(*) FROM email_subscribers GROUP BY 1, 2"
```
