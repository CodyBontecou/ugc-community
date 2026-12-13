-- Rejection email (lib/job-board/rejection-email.ts): one transactional email to the brand when its listing is rejected,
-- with the reviewer's reason when there is one. rejected_at starts the send window; rejection_reason is the text the brand
-- sees (review_notes stays private); rejection_email_sent_at is claimed before sending, so overlapping cron runs never
-- send twice, and a failed send clears it for the next run.
ALTER TABLE board_jobs ADD COLUMN rejected_at TEXT;
ALTER TABLE board_jobs ADD COLUMN rejection_reason TEXT;
ALTER TABLE board_jobs ADD COLUMN rejection_email_sent_at TEXT;

-- Listings rejected before this ships were never emailed and won't be now.
UPDATE board_jobs SET rejection_email_sent_at=strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE status='rejected';
