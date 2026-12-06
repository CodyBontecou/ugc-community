# Email lists

Opt-in email built from the redesign canvas (EmailCapture / EmailMessages artboards). Data is in `JOB_BOARD` (migration `0018_email_subscribers.sql`).

| List | Who | Sends |
| --- | --- | --- |
| `jobs` | Creators | The Monday jobs email (automatic) |
| `creators` | Brands | Opt-in is recorded; the weekly list of available creators isn't built yet |

## How a sign-up works

- **Double opt-in.** A typed address gets a confirmation link (`/api/email/confirm`, valid 7 days) and nothing else until it is clicked. A signed-in account turning a list on with its own verified address skips confirmation.
- **Limits.** At most 3 confirmation emails per address and list per 24 hours, and one a minute. A send that fails doesn't count.
- **No leaks.** A signed-out visitor always sees "Check your inbox", whether or not the address is already on the list.
- **Unsubscribe.** Every list email has a `List-Unsubscribe` one-click header (RFC 8058, `POST /api/email/unsubscribe`) and a footer link to `/email/unsubscribe?token=…`. That page changes nothing on GET (mail scanners open links) and needs no sign-in. Settings › Email preferences has toggles for signed-in members.
- **Analytics.** Server event `email_subscribed` with `placement` (feed, hero, job, guide, applied, posted, settings…), and browser `form_*` events with `form: "email"`. Never the address.

Sign-up spots: homepage/`/jobs` band and empty state (static Worker HTML, plain form post plus `lib/email-list/enhance.ts`), hero link, job detail card, the end of creator guides, after applying, after posting a job (brand list), Settings.

## The Monday jobs email

`lib/email-list/digest.ts`, run from the existing 10-minute cron in `cloudflare-worker.ts`:

- Window: Monday 14:00 UTC to Tuesday 14:00 UTC. Up to 50 sends per run until everyone has the edition.
- Content: jobs published in the 7 days before the window opened that are still open, featured first, up to 12.
- Skipped when fewer than 3 jobs qualify (`MIN_DIGEST_JOBS`).
- Goes to confirmed `jobs` subscribers who confirmed before the window opened. `email_sends` makes each edition go out at most once per person. A rate-limited send is retried on the next run; any other failure is not.
- Sender `jobs@ugc.community` (in `allowed_sender_addresses` in `wrangler.jsonc`).
- **Requires `EMAIL_POSTAL_ADDRESS`** (a Worker variable or secret on production). CAN-SPAM needs a postal address in bulk mail, so without it the email never sends. Staging has no crons, so it never sends.

Check who's subscribed:

```sh
wrangler d1 execute JOB_BOARD --remote --command "SELECT list, status, COUNT(*) FROM email_subscribers GROUP BY 1, 2"
```
