-- Job board growth features: tags, comparable pay, paid add-ons, job alerts, listing reports, saved jobs,
-- social posts and company pages. Times are ISO-8601 UTC strings, like board_jobs.
-- No semicolons inside comments: the test helper splits this file on them.

-- Tags (lib/job-board/tags.ts): platforms, niches and "worldwide". They drive the /ugc-jobs/<tag> pages, the
-- tag filter, alerts and feeds. Set from the structured submission and editable in review.
CREATE TABLE IF NOT EXISTS board_job_tags (
  job_id TEXT NOT NULL,
  tag TEXT NOT NULL,
  PRIMARY KEY (job_id, tag)
);
CREATE INDEX IF NOT EXISTS board_job_tags_tag ON board_job_tags(tag, job_id);

INSERT OR IGNORE INTO board_job_tags (job_id, tag)
  SELECT j.id, p.value FROM board_jobs j, json_each(json_extract(j.submission_terms, '$.deliverables.platforms')) p
  WHERE j.submission_terms IS NOT NULL AND json_valid(j.submission_terms) AND p.value IN ('tiktok', 'instagram', 'youtube');
INSERT OR IGNORE INTO board_job_tags (job_id, tag)
  SELECT id, 'worldwide' FROM board_jobs
  WHERE submission_terms IS NOT NULL AND json_valid(submission_terms) AND json_extract(submission_terms, '$.eligibility.worldwide') = 1;

-- Guaranteed pay per video in approximate US dollars, for the minimum-pay filter and the "highest pay" sort.
-- NULL when pay isn't guaranteed or can't be put per video. lib/job-board/pay.ts computes it for new listings
-- with the same rule and the same fixed exchange rates as this backfill.
ALTER TABLE board_jobs ADD COLUMN pay_per_video_usd REAL;
UPDATE board_jobs SET pay_per_video_usd = ROUND(
  CASE
    WHEN json_extract(submission_terms, '$.pay.unit') = 'per_video' THEN cash_amount
    WHEN json_extract(submission_terms, '$.pay.unit') = 'per_campaign' AND json_extract(submission_terms, '$.deliverables.per') = 'campaign' THEN cash_amount / json_extract(submission_terms, '$.deliverables.videos')
    WHEN json_extract(submission_terms, '$.pay.unit') = 'per_week' AND json_extract(submission_terms, '$.deliverables.per') = 'week' THEN cash_amount / json_extract(submission_terms, '$.deliverables.videos')
    WHEN json_extract(submission_terms, '$.pay.unit') = 'per_month' AND json_extract(submission_terms, '$.deliverables.per') = 'month' THEN cash_amount / json_extract(submission_terms, '$.deliverables.videos')
  END *
  CASE json_extract(submission_terms, '$.pay.currency')
    WHEN 'USD' THEN 1.0 WHEN 'EUR' THEN 1.08 WHEN 'GBP' THEN 1.27 WHEN 'CAD' THEN 0.73 WHEN 'AUD' THEN 0.66
  END, 2)
WHERE compensation_type IN ('cash', 'mixed') AND cash_amount > 0 AND submission_terms IS NOT NULL AND json_valid(submission_terms)
  AND json_extract(submission_terms, '$.deliverables.videos') > 0;

-- Paid add-ons besides "featured" (lib/job-board/upgrades.ts). highlight_until colours the row. bump_until keeps
-- the listing on auto-bump, and bumped_at is when it last went back to the top of the date order. Both windows
-- start at publication, like featured_until.
ALTER TABLE board_jobs ADD COLUMN highlight_until TEXT;
ALTER TABLE board_jobs ADD COLUMN bump_until TEXT;
ALTER TABLE board_jobs ADD COLUMN bumped_at TEXT;
-- Company pages (/companies/<slug>), filled for new and older listings by lib/job-board/companies.ts.
ALTER TABLE board_jobs ADD COLUMN company_slug TEXT;
CREATE INDEX IF NOT EXISTS board_jobs_company_slug ON board_jobs(company_slug, status);

CREATE TABLE IF NOT EXISTS board_job_upgrades (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('highlight', 'bump')),
  amount_cents INTEGER,
  checkout_id TEXT NOT NULL UNIQUE,
  payment_intent TEXT,
  paid_at TEXT NOT NULL,
  starts_at TEXT,
  ends_at TEXT,
  -- Set when the payment can't be used (listing gone, or the same add-on already held). refunded_at is set only once
  -- Stripe confirms the refund, so a failed refund stays due and the webhook retry or the cron sends it again.
  refund_due_at TEXT,
  refunded_at TEXT
);
CREATE INDEX IF NOT EXISTS board_job_upgrades_job ON board_job_upgrades(job_id, kind);

-- Job alerts (lib/job-board/alerts.ts). A saved search mailed daily or weekly once its address is confirmed.
-- Its confirm, manage and unsubscribe links carry an HMAC of the alert id, so no token is stored.
-- last_run_at is both when the alert was last checked and the "published after" cursor for its next email.
CREATE TABLE IF NOT EXISTS board_alerts (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  user_id TEXT,
  q TEXT NOT NULL DEFAULT '',
  pay TEXT NOT NULL DEFAULT '',
  tag TEXT NOT NULL DEFAULT '',
  min_pay INTEGER,
  frequency TEXT NOT NULL DEFAULT 'daily' CHECK (frequency IN ('daily', 'weekly')),
  created_at TEXT NOT NULL,
  confirmed_at TEXT,
  unsubscribed_at TEXT,
  last_run_at TEXT,
  sent_count INTEGER NOT NULL DEFAULT 0,
  confirm_sent_at TEXT,
  confirmations_sent INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS board_alerts_email ON board_alerts(email);
CREATE INDEX IF NOT EXISTS board_alerts_due ON board_alerts(confirmed_at, unsubscribed_at, last_run_at);

-- Reports on job listings (lib/job-board/job-reports.ts). reporter_key works as for creator space reports.
-- One report per reporter per listing, ever: after an admin republishes a listing, the same people can't pause it again.
CREATE TABLE IF NOT EXISTS board_job_reports (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL,
  reporter_key TEXT NOT NULL,
  reporter_user_id TEXT,
  reason TEXT NOT NULL CHECK (reason IN ('scam', 'payment', 'broken_link', 'filled', 'misleading_pay', 'other')),
  details TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  resolved_at TEXT,
  resolution TEXT CHECK (resolution IN ('dismissed', 'actioned'))
);
CREATE UNIQUE INDEX IF NOT EXISTS board_job_reports_once ON board_job_reports(job_id, reporter_key);
CREATE INDEX IF NOT EXISTS board_job_reports_open ON board_job_reports(resolved_at, job_id);

-- Jobs a signed-in creator saved for later.
CREATE TABLE IF NOT EXISTS board_saved_jobs (
  user_id TEXT NOT NULL,
  job_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, job_id)
);

-- Automatic posts of newly published listings to social channels (lib/job-board/social.ts), one row per channel.
CREATE TABLE IF NOT EXISTS board_social_posts (
  job_id TEXT NOT NULL,
  channel TEXT NOT NULL,
  posted_at TEXT,
  external_id TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (job_id, channel)
);
