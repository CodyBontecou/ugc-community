# Phase 1: portfolio upgrades and verified work

Status: draft for review (2026-12-06). Designs: "Creator — portfolio and verified work" row on the redesign canvas.

## Why

ugc.community becomes a creator community step by step. Phase 1 makes the creator profile into a real portfolio and adds the
one thing no other UGC site can show: **work a brand confirmed hiring the creator for, through this board**. Each creator
gets value from day one, so nothing here depends on other creators joining. Brands get a better-sorted directory and
applications they can trust.

## What exists today

- `board_creator_profiles.profile_json`: name, headline, bio, location, niches, availability, four links (zod schema in
  `lib/job-board/profiles.ts`). Snapshotted into each application.
- Searchable opt-in with `public_slug` → `/ugc-creators/<slug>`; share link `/creator-profile/<shareId>`.
- Creator spaces: custom HTML/CSS, image uploads to R2 (`CREATOR_MEDIA`), up to 12 `<ugc-video>` link cards with saved
  thumbnails (`lib/job-board/space-video.ts`: YouTube, TikTok, Instagram, Vimeo). Reports + moderation (0014).
- Applications are emailed to the listing's `application_email`. Brands view the applicant at
  `/applications/<id>/profile` (no account). **There is no hired state anywhere**: hires happen off-platform.
- Availability calendar (0017).

## Part A: portfolio upgrades

### A1. Portfolio items (structured, not only inside the custom space)

A creator adds up to **24 portfolio items**. Each one is one of:

- a **video link** (the four platforms we already parse),
- an **uploaded video** (A1b), for work that lives on brand accounts, in Drive, or nowhere public (**paused**, see A1b),
- an **image upload** (re-uses space-media) (left out, see below).

Fields per item:

| Field | Notes |
| --- | --- |
| url / platform / video id | Links: parsed with `parseVideoUrl`; thumbnail fetched on save as today |
| stream id / duration / status | Uploads: from Cloudflare Stream (A1b) |
| title | 80 chars, defaults to the platform title |
| formats | 1–3 from a fixed list: Hook, Testimonial, Unboxing, Demo / how-to, GRWM, Voiceover, Skit, Before/after, Raw footage |
| niche | One of the creator's niches |
| made for | Optional brand name, free text, shown as "Made for Acme" with **no** verified mark |
| featured | Up to 3 items are featured at the top of the profile |
| position | Manual order (drag) |

Rules
- Profile pages never embed a third-party player (same as the spaces rule). Link cards open the video on its platform.
  Uploaded videos (paused, see A1b) would play in our own player on the profile.
- Items are part of the creator's current profile, not the application snapshot: like the space, hiding one removes it
  everywhere. The application snapshot keeps its links.
- Items can be reported. A hidden item (`hidden_at`) disappears from public pages and shows "Hidden by moderation" to its owner.

### A1b. Video uploads

**Paused 2026-12-06, before launch.** Phase 1 ships with links only. Uploads needed paid Stream storage plus an
approval queue (an admin, helped by an AI review of sampled frames) to keep unreviewed media off the site, which was
more than phase 1 needs. The built version is in git history on `feature/community-phase-1` (commits f51d4a5, 9c153aa,
2c7a75d). `creator_portfolio_items` keeps the `kind`/`stream_*`/`duration_s` columns, unused, so uploads can return
without a table rebuild. Custom space image uploads were paused at the same time (docs/job-board.md).

The original plan, kept for when uploads return:

Decided 2026-12-06: uploads ship in phase 1, next to links.

- Hosting: **Cloudflare Stream**. Creators upload straight from the browser to a one-time Stream upload URL (direct
  creator upload) that our Worker requests with `maxDurationSeconds`, so long files are refused by Stream, not by us.
  Stream makes the thumbnail and the adaptive versions; profiles play them with Stream's player.
- Limits: **12 uploaded videos** per creator (inside the 24 total), **up to 90 seconds** and **200 MB** each,
  MP4 / MOV / WebM.
- States: `uploading` → `processing` → `ready` | `failed`. Only `ready` videos show publicly. The editor shows progress
  and a clear error for too long, too large, wrong type, and failed processing.
- Moderation: uploads appear when ready, with the report button like spaces. Reported uploads go to the admin queue
  and the decision-shadow scorer (shadow only). Hiding sets `hidden_at`; deleting an item deletes the Stream video.
- Suspension hides the videos (our pages already check the account). Account deletion also deletes the creator's
  Stream videos.
- Setup: a Stream subscription and an API token secret (`STREAM_API_TOKEN`, `STREAM_ACCOUNT_ID`) in production and
  staging. Cost scales with minutes stored and delivered: watch it in the first month (12 × 90 s caps storage at 18
  minutes per creator).

### A2. Rates

Optional, all in USD, all "starting at":

- One video
- Bundle of 3 videos
- Raw footage add-on
- Paid usage, per 30 days
- Whitelisting / Spark Ads, per 30 days
- Rush (under 72 h) add-on

Visibility, chosen by each creator (decided 2026-12-06): `public` (profile + directory), `applications` (only in
applications they send; the default for new rates), or `hidden`.
Stored on the profile (`profile_json.rates`, `profile_json.ratesVisibility`) so it is snapshotted with applications.
The directory shows "From $X" (the one-video rate) and can filter by it.

### A3. Profile page layout

Order on `/ugc-creators/<slug>` and the share/applicant pages:

1. Header: avatar, name, headline, location, niches, **verified jobs count**, "From $X", primary actions (Contact via
   links / Share), availability summary.
2. Featured (up to 3, large).
3. Portfolio grid, filter chips by format (only formats that have items).
4. Verified work (Part B).
5. Rates card (if visible).
6. Availability (existing), then the custom space (existing).

### A4. Media kit

`/ugc-creators/<slug>/kit`: one printable page (rates, featured work as thumbnails with links, verified work, contact
links). Saved as PDF with the browser's print. No PDF generation on the server in phase 1.

### A5. Directory

`/ugc-creators` gets filters: format, niche, "Has verified work", max starting rate. Cards show the verified count and
"From $X". Sort: verified count, then recently updated.

## Part B: verified work

### The claim

"Verified" means: **the address that received this creator's application through ugc.community confirmed that they
hired them for that job.** Nothing more. The UI says "Hired through ugc.community" and the job + month, never "top
creator" or a score.

### Flow

1. Creator dashboard → Applications. A sent application (`status='sent'`) shows "Got hired? Ask {company} to confirm".
2. The creator can add a short note to the brand (optional, 280 chars). We send one email to the application's
   `recipient`: "Did you hire Maya Rivera for *Morning skincare routine*?" with **Yes, we hired them** and
   **No** buttons. Both open `/collabs/confirm/<token>`; nothing changes on a GET.
3. Brand page (no account): confirm or decline. On confirm, optional:
   - testimonial (280 chars) with name and role,
   - "Show our company name" (default on; off shows "A skincare brand").
4. Creator gets an email. The confirmed job appears on their profile under Verified work. The creator can hide it
   (not edit it). A testimonial can't be edited by the creator.

States: `requested` → `confirmed` | `declined` | `expired` (14 days) | `withdrawn` (by the creator), and `revoked`
(admin). One reminder email after 7 days if still `requested` (decided 2026-12-06: 14-day window). "Declined" is shown only to the creator, as
"Not confirmed", and never publicly.

### Limits and abuse

- One request per application, ever (a declined or expired request can't be resent).
- Max 5 open requests per creator.
- Request only for listings that were published and had an `application_email`.
- Not allowed when the listing's `submitter_user_id` is the creator, or the recipient email equals the creator's
  account email (self-confirmation). Those requests are refused with a plain message.
- Tokens: 32 random bytes, stored as SHA-256, single use for the decision, expire with the request.
- Brand confirm page has "This wasn't us / report" → creates a report for admin review. Admin can revoke a collab.
- Testimonials go through the existing report flow and the decision-shadow scorer (as a new `subject_type`, shadow only).

### Later (not phase 1)

- "Hired them? Let them know" link in the application email itself (brand-initiated).
- Poster dashboard: confirm hires for jobs posted by a signed-in poster.
- Results (views, CTR) on a verified job, entered by the brand.

## Rules from the second round of designs

- **Empty sections are left out.** A public profile doesn't show Featured, Verified work or Rates when they're empty,
  and never shows "0 verified jobs". With rates hidden it says "Rates on request".
- **New creator checklist** on the dashboard: profile basics, searchable, 3+ videos, rates, first verified job. It
  goes away when all five are done or the creator dismisses it.
- **Brand side.** The applicant profile page and application email show the verified count, featured work (links
  only in the email, no thumbnails) and the rates sent with the application (snapshot; left out if the creator
  hides rates from applications). Portfolio and verified work are the creator's current ones.
- **Dashboard > Verified work.** Per confirmed job: show on profile (hidden jobs don't count anywhere), link one
  portfolio video to it, report the testimonial. Revoked jobs show "Removed by ugc.community".
- **Reports.** Portfolio videos (linked and uploaded), testimonials and confirmation requests can be reported, no
  account needed, one report per person per item. Admin queue at `/admin/reports` with the actions Hide video,
  Keep, Revoke confirmation, Remove text only, Cancel request. Every action emails the creator and is logged with the
  admin. Shadow scores are shown but not used.
- **Mobile.** Add sheet offers camera-roll upload or paste a link. The creator fills in title and formats while the
  file uploads; the item is added when the upload finishes.

## Dark mode

Follows the AGENTS.md dark rule (neutral black `#0A0A0A` / `#111111`, no gradients, white primary buttons, flat coral
`#FF9A8B`). New elements use existing dark tokens from `app/globals.css`:

| Element | Light | Dark |
| --- | --- | --- |
| Verified badge | `#E9F8EE` / `#0F5C2E` | `--color-success-soft` `#0F2419` / `--color-success` `#8FE0B5` |
| "Waiting for brand" status | `#FFF3E0` / `#8A4B00` | `--color-amber-100` `#3A2C12` / `--color-amber-700` `#FCD34D` |
| Neutral status pills, switch off | `#F4EEEA` | `#1F1F1F` |
| Selected chip / format tag | ink bg, white text | `#EDEDED` bg, `#111111` text |
| Progress, switch on, featured star | `#E0457B` | `#FF9A8B` |
| Platform label on thumbnails | white 92% | `rgba(10,10,10,.85)` with light text |
| Video placeholder tints | pastels | the dark accent tints (peach-200, butter-soft, …) |
| Avatars | fixed pastel + dark initial | unchanged (as in 30404fc) |

Emails stay light.

## Data

Migrations are additive (see CLAUDE.md: deploy applies them before code).

Built as one migration, `migrations/job-board/0022_community_portfolio.sql`, with three tables:

- `creator_portfolio_items`: video links (`kind` = `link`; the `upload` kind and Stream columns are unused while uploads are paused); link thumbnails are stored
  in CREATOR_MEDIA under `portfolio-media/` (not `space-media/`, whose cleanup deletes every file of a user).
  `hidden_at` and `hidden_note` are set by moderation.
- `board_collabs`: verified work. `token_hash` (first email) and `reminder_token_hash` (day-7 reminder) are SHA-256
  hashes; both links work until the request is answered or expires, and the status decides whether a link still
  works. `portfolio_item_id` links one portfolio video to a confirmed job; `revoked_note` is the admin's note.
- `community_reports`: reports on portfolio items, testimonials and confirmation requests, one open report per
  reporter and subject, resolved by an admin (`resolved_by` is the admin's email).

Rates live in `profile_json` (schema change in `lib/job-board/profiles.ts`, all optional, so old rows still parse).

## Built differently from the designs (2026-12-06)

- Image portfolio items and a per-item niche were left out: the designs only show videos, and niches stay on the profile.
- Reordering uses up/down buttons rather than drag and drop (works with a keyboard and on phones).
- Reports on portfolio items, testimonials and confirmation requests get no shadow decision score:
  `decision_scores.subject_type` only allows `job` and `space`, and widening it needs a table rebuild.
- "How verification works" is an inline explainer on the profile, not a docs page.

## Measuring it

- Share of creators with a saved profile who have ≥3 portfolio items (goal: 40% after 30 days).
- Verification: requests sent, confirm rate, time to confirm.
- Directory → profile views, and profile → link clicks (existing analytics events, new `portfolio_item_open`).
- Applications from profiles with verified work vs. without (sent → confirmed rate).

## Build order

1. Portfolio items + editor + profile layout (A1, A3), behind a flag; seed from existing space videos on opt-in.
2. ~~Video uploads (A1b)~~: paused before launch.
3. Rates + directory filters (A2, A5).
4. Verified work (B): migration, request, emails, brand page, profile section, admin revoke.
5. Media kit (A4).

## Decisions (2026-12-06)

1. ~~Uploads and links both ship in phase 1~~. Changed the same day: links only; uploads paused (A1b).
2. Each creator chooses rate visibility: hidden, public, or applications only (default for new rates: applications only).
3. Brands have 14 days to answer a verification request, with one reminder on day 7.
