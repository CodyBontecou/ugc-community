-- Day-3 results email (lib/job-board/results-email.ts): one email per brand listing, three days after it goes live,
-- with its views, apply clicks and applications. results_email_sent_at is claimed before sending, so overlapping cron
-- runs never send twice; a failed send clears it for the next run.
ALTER TABLE board_jobs ADD COLUMN results_email_sent_at TEXT;

-- Listings live before this feature never get it. Those published before 2026-12-05 had their published_at reset to
-- 2026-12-04 22:27 by the D1 cutover (most were posted in November), so "your listing's first 3 days" would be wrong,
-- and the one brand paying then is followed up personally (owner decision 2026-12-08).
UPDATE board_jobs SET results_email_sent_at='2026-12-08T00:00:00.000Z' WHERE published_at IS NOT NULL AND published_at<'2026-12-05';

-- Addresses that turned the results email off (its footer link, or a mail provider's one-click unsubscribe).
CREATE TABLE IF NOT EXISTS board_results_email_optouts (
  email TEXT PRIMARY KEY,
  created_at TEXT NOT NULL
);
