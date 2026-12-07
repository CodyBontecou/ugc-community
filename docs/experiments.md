# Design experiments

The site can run one design experiment at a time: the current design (control)
against a variant, measured with the first-party analytics in `docs/analytics.md`.

**Status: ended 2026-12-07.** The owner ended `design-glaze-2026-12` to ship the
v3 redesign (rotating featured rail, homepage showcase, job stats; see
`components/showcase/`). Everyone now sees control and nothing is tagged. The
notes below describe how it ran, for the next experiment.

The experiment, `design-glaze-2026-12`, compared the sunset design with
**glaze**, a rhode-inspired skin: espresso and milk neutrals, a dusty pink
accent, lowercase Inter Tight headings, tighter corners and pale glaze-gradient
primary buttons. Glaze has light and dark versions and follows each visitor's
Light/Dark/System choice, so the test compares style, not darkness.

## Who is in it

- Only visitors who chose **Allow analytics** and send no Do Not Track or
  Global Privacy Control signal. Everyone else always sees control and is
  never measured. This keeps the test inside the existing consent.
- Each such browser is assigned once, 50/50, and keeps its design on later
  visits (`localStorage` key `ugc.exp.design-glaze-2026-12`).
- Someone who opts in mid-page is assigned then, but the design changes from
  their next page load, so a page never changes under them.
- Withdrawing consent clears the assignment and the `ugc_exp` cookie.

## How it works

| Piece | File |
| --- | --- |
| Config, kill switch, head script, cookie parsing | `lib/experiments/design.ts` |
| Glaze skin (token overrides, fonts, buttons) | `app/globals.css`, "Glaze design" section; fonts in `app/layout.tsx` |
| Arm on browser event batches | `lib/analytics/client.ts`, `model.ts` (`arm`), `store.ts` |
| Arm on server outcomes (profile saved, application sent, job submitted) | `lib/analytics/server.ts` via the `ugc_exp` cookie |
| Report | `lib/experiments/report.ts`, `/dashboard/admin/experiments` |
| Tests | `lib/experiments/experiments.test.ts` (`pnpm test:experiments`) |

`EXPERIMENT_SCRIPT` runs inline in `<head>` of both page shells (the Next app
and the public Worker) right after the theme script. It sets
`<html data-design="glaze">` before first paint, so there is no flash. Pages
are identical HTML for both arms, so the edge page cache needs no change.

The arm is stored in each event's `properties` JSON as `exp` and `arm`. No
migration is needed and events keep the 90-day retention.

## Previewing

Add `?design=glaze` or `?design=control` to any URL to preview a design for the
rest of the tab, without being assigned or counted. `?design=off` ends it.

## Reading the results

`/dashboard/admin/experiments` (admins) shows sessions per arm and, for each
action, the share of sessions that did it, the difference with a 95% range, and
the chance glaze is better (a Beta-Binomial comparison). A verdict needs at
least 100 sessions per arm, 10 sessions with the action, and a chance of 95% or
more either way.

Traffic is low (about 50 consented sessions a month in late 2026), so:

- Engagement (30s focused, 75% scroll), searches and form starts fill first.
  Apply clicks, applications and job submissions will take months.
- Sessions from one browser share an arm, so the chances are a little
  optimistic. Look for differences that hold over several weeks.
- Pair the numbers with qualitative feedback (show both designs to a few
  creators and brands with the preview links).

## Pausing, ending, shipping

- Pause or end: set `status` in `DESIGN_EXPERIMENT` to `"paused"` or `"ended"`
  and deploy. Everyone sees control at once and tagging stops; assignments stay
  stored, so resuming keeps people in their arm.
- Ship glaze: make its tokens the defaults, remove the skin's selectors and the
  experiment, and update the button rule in `AGENTS.md`.
- A new experiment: use a new `key` (old cookies and events are then ignored)
  and a new `startedAt`.
