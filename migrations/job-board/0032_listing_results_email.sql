-- Day-3 results email (lib/job-board/results-email.ts): one email per brand listing, three days after it goes live,
-- with its views, apply clicks and applications. results_email_sent_at is claimed before sending, so overlapping cron
-- runs never send twice; a failed send clears it for the next run.
ALTER TABLE board_jobs ADD COLUMN results_email_sent_at TEXT;

-- The D1 cutover reset published_at to 2026-12-04 22:27 on listings posted in November, so their real go-live dates are
-- lost and "your listing's first days" would be wrong: they never get it. Listings created from Dec 4 on keep it.
UPDATE board_jobs SET results_email_sent_at='2026-12-08T00:00:00.000Z' WHERE published_at IS NOT NULL AND published_at<'2026-12-05' AND created_at<'2026-12-04';

-- Addresses that turned the results email off (its footer link, or a mail provider's one-click unsubscribe).
CREATE TABLE IF NOT EXISTS board_results_email_optouts (
  email TEXT PRIMARY KEY,
  created_at TEXT NOT NULL
);
