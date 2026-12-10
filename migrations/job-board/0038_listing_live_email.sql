-- "Your listing is live" email (lib/job-board/live-email.ts): one transactional email to the brand when its listing is
-- published. live_email_sent_at is claimed before sending, so overlapping cron runs never send twice; a failed send
-- clears it for the next run.
ALTER TABLE board_jobs ADD COLUMN live_email_sent_at TEXT;

-- Listings already published when this ships went live without it (some brands were told by hand): they never get it.
UPDATE board_jobs SET live_email_sent_at=strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE published_at IS NOT NULL;
