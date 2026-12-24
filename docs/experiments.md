# Experiments

The site runs one experiment at a time: control against a variant, measured
with the first-party analytics in `docs/analytics.md`.

## Running: `feed-mobile-apply-chip-2026-12`

Started 2026-12-24, planned end 2027-01-07, exposure `/`, primary metric Opened
a job. On phones (feed narrower than 768px) a feed row has no button (control)
against a small flat Apply button under the pay figure, styled like the desktop
Apply chip: ink fill on Featured rows, outlined on the others, no gradient
(variant). It is decoration inside the row link, so the whole row still goes to
the job. The desktop row is the same in both arms. Baseline about 34% (the last
result: 32.0% control, 34.6% variant); at about 43 sessions a day only a swing
of about 12 points or more is detectable in two weeks.

## Who is in it

- Only visitors analytics may measure: an explicit **Allow analytics**, or no
  choice yet where analytics is on by default (outside the EEA, UK and CH).
  Never with Do Not Track or Global Privacy Control. Everyone else always sees
  control and is never measured.
- Each such browser is assigned once, 50/50, and keeps its arm on later visits
  (`localStorage` key `ugc.exp.<key>`).
- Someone who opts in mid-page is assigned then, but the arm shows from their
  next page load, so a page never changes under them.
- Withdrawing consent clears the assignment and the `ugc_exp` cookie.
- Only sessions that viewed the experiment's page (`exposurePath`, `/`) count.

## How it works

| Piece | File |
| --- | --- |
| Config, kill switch, head script, cookies | `lib/experiments/experiment.ts` |
| Showing one arm (`data-exp-show`) | `app/globals.css`, "Experiment" section |
| The arms in the page | `components/showcase/home.tsx` (`FeedRow`) |
| Region cookie on the first page | `public-worker.ts` → `withRegionCookie` |
| Arm on browser event batches | `lib/analytics/client.ts`, `model.ts` (`arm`), `store.ts` |
| Arm on server outcomes (profile saved, application sent, job submitted) | `lib/analytics/server.ts` via the `ugc_exp` cookie |
| Report | `lib/experiments/report.ts`, `/dashboard/admin/experiments` |
| Tests | `lib/experiments/experiments.test.ts` (`pnpm test:experiments`) |

`EXPERIMENT_SCRIPT` runs inline in `<head>` of both page shells (the Next app
and the public Worker) right after the theme script. Pages carry both arms;
the script sets `<html data-exp-view="variant">` before first paint and CSS
hides the other arm, so there is no flash. Pages are identical HTML for both
arms, so the edge page cache needs no change.

Where analytics is on by default, the region is only known after
`/api/analytics/region` answers, which is after paint. So the public Worker
adds a `ugc_region=opt-out` cookie (one day) to HTML pages for visitors in
those countries, after the page cache, and the head script reads it. It is
never set in opt-in regions, with a privacy signal, or while no experiment
runs. Like the analytics session cookie, it makes later requests skip the edge
page cache.

The arm is stored in each event's `properties` JSON as `exp` and `arm`. No
migration is needed and events keep the 90-day retention.

## Previewing

Add `?exp=variant` or `?exp=control` to any URL to preview an arm for the rest
of the tab, without being assigned or counted. `?exp=off` ends it.

## Reading the results

`/dashboard/admin/experiments` (admins) shows homepage sessions per arm and,
for each action, the share of sessions that did it, the difference with a 95%
range, and the chance the variant is better (a Beta-Binomial comparison). The
row marked "decides" is the primary metric. A verdict needs at least 100
sessions per arm, 10 sessions with the action, and a chance of 95% or more
either way.

- Sessions from one browser share an arm, so the chances are a little
  optimistic.
- Apply clicks, applications and job submissions are rare; don't read them
  from a two-week test.

## Pausing, ending, shipping

- Pause or end: set `status` in `EXPERIMENT` to `"paused"` or `"ended"` and
  deploy. Everyone sees control at once, tagging stops, and the Worker stops
  setting the region cookie; assignments stay stored, so resuming keeps people
  in their arm.
- Ship the variant: remove the control markup and the `data-exp-show`
  attributes, and set `status` to `"ended"`.
- A new experiment: use a new `key` (old cookies and events are then
  ignored), a new `startedAt`, labels, `exposurePath` and `primaryMetric`, and
  mark the arms in the page with `data-exp-show`.

## isobot runs experiments

Decided by the owner on 2026-12-09: isobot monitors, decides and starts
experiments on its own, like its pricing train does with prices. Every step is
posted to the staff channel.

- **Results:** `GET /api/experiments/report` with
  `Authorization: Bearer $EXPERIMENTS_REPORT_TOKEN` (a secret on the app Worker;
  isobot holds the same value). It returns the admin page's numbers as JSON plus
  `recommendation`. Aggregate counts only.
- **The rule** (`decide` in `lib/experiments/report.ts`, the same for every
  experiment): the primary metric says "Control likely better" at any time →
  `stop-keep-control`; otherwise the planned end has passed → `ship-variant`;
  otherwise `continue`. isobot acts on `recommendation` and doesn't judge the
  numbers itself.
- **Acting:** `stop-keep-control` removes the variant markup and sets `status`
  to `"ended"`; `ship-variant` removes the control markup and the
  `data-exp-show` attributes and sets `status` to `"ended"` (see "Pausing,
  ending, shipping"). Either way, add the result to "Past experiments" below.
- **Starting the next one:** once nothing is running, isobot may design and
  start a new experiment, one at a time, by following "A new experiment" and
  these bounds:
  - **May change:** copy, layout, order and visibility of existing elements on
    public pages (`/`, `/jobs`, job pages, tag pages, `/ugc-creators`,
    `/advertise`, `/tutorials`), built from data the page already has or a
    read-only D1 query.
  - **Never:** prices or anything paid (Featured, Boost, checkout), the privacy
    policy, consent and analytics behaviour, sign-in and accounts, emails,
    posting or applying flows' fields and validation, admin pages, migrations,
    or claims that aren't true (every number shown comes from live data).
  - **Each experiment:** one change, a hypothesis, a primary metric from
    `METRICS` that the change could move, `exposurePath` the page it changes,
    and a `plannedEnd` 14 days out unless traffic says otherwise. Note the
    baseline and the smallest effect two weeks can detect in the PR.
  - **The same rule** decides it. Don't extend a test because the result is
    unclear.

## Past experiments

- `feed-mobile-apply-chip-2026-12` (2026-12-24 to 2027-01-07, running): phone feed rows
  without a button (control) against a small flat Apply button under the pay
  figure (variant). Primary: Opened a job (baseline about 34%; only a swing of
  about 12 points or more is detectable).
- `feed-mobile-brief-2026-12` (2026-12-10 to 12-24, ended, variant shipped):
  phone feed rows with company and volume (control, 194 sessions) against
  company, the one-line brief and up to three platform/niche pills (variant,
  156 sessions). Primary: Opened a job (baseline 24%; only a swing of about 12
  points or more was detectable). Result: no clear difference, so the rule said
  ship the variant. Opened a job 32.0% (62) vs 34.6% (54); engaged 30s or more
  40.2% (78) vs 37.8% (59); scrolled 75% 24.7% (48) vs 26.3% (41); searched or
  filtered jobs 2.6% (5) vs 8.3% (13), variant likely better; opened a brief
  32.0% (62) vs 34.6% (54); clicked apply 12.4% (24) vs 10.3% (16); started a
  form 12.4% (24) vs 15.4% (24); saved a profile 4.1% (8) vs 1.9% (3); sent an
  application 2.6% (5) vs 1.9% (3) and submitted a job 1.5% (3) vs 2.6% (4),
  both not enough data. Everything else was no clear difference.

- `hero-stats-2026-12` (2026-12-09, ended the same day): the hero subhead
  against a live stat line of open jobs and pay. Primary: Opened a job
  (baseline 24%). Ended by the owner, undecided, when the feed-first homepage
  (no hero, RemoteOK-style feed with Featured pinned on top) replaced the hero.

- `design-glaze-2026-12` (2026-12-05 to 12-07): the sunset design against
  **glaze**, a rhode-inspired skin. Ended by the owner to ship the v3 redesign.
  The skin is still in `app/globals.css` and its fonts in `app/layout.tsx`, but
  nothing turns it on.
