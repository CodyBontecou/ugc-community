# Experiments

The site runs one experiment at a time: control against a variant, measured
with the first-party analytics in `docs/analytics.md`.

## Running: `hero-stats-2026-12`

**Homepage hero: subhead or live stat line.** Control keeps the subhead
("Brands post paid video work for creators…"). The variant replaces it with a
stat line read from D1 on every render: open jobs, jobs that pay cash, the
per-video pay range and the best monthly pay ("14 open jobs · 9 pay cash ·
$5–$100 per video · up to $1,500/mo"). Stats too small to help are left out
(`heroStats` in `lib/job-board/showcase-display.ts`).

- **Started** 2026-12-09, **decide on** 2026-12-24.
- **Decides:** "Opened a job" (a homepage session that went on to view a job
  page, expand a brief or click apply). Baseline before the test: 24% of
  homepage sessions (36 of 151, 2026-12-06 to 12-09, bot burst removed).
- **What it can show:** about 43 homepage sessions a day gives roughly 300 per
  arm in two weeks. That resolves only a large change (24% to about 36%, or a
  similar drop). Telling 24% from 30% would take about 40 days. The owner chose
  a two-week harm check on 2026-12-09.
- **Decision rule:** "Control likely better" on Opened a job: end it and keep
  the subhead. Anything else ("Variant likely better", "No clear difference" or
  "Not enough data yet"): ship the stat line.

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
| The arms in the page | `components/showcase/home.tsx` (hero) |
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

## Past experiments

- `design-glaze-2026-12` (2026-12-05 to 12-07): the sunset design against
  **glaze**, a rhode-inspired skin. Ended by the owner to ship the v3 redesign.
  The skin is still in `app/globals.css` and its fonts in `app/layout.tsx`, but
  nothing turns it on.
