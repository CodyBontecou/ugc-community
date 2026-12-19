-- "Your listing closes soon" email (lib/job-board/closing-email.ts): the closing_at it was claimed for, so each closing
-- date gets one reminder and an extended listing gets its own before its new date.
ALTER TABLE board_jobs ADD COLUMN closing_email_for TEXT;

-- One row per reminder sent, for measurement (scripts/closing-email-report.sql): a listing whose closing_at is later
-- than the closing_at a reminder was sent for was extended after it.
CREATE TABLE IF NOT EXISTS board_closing_emails (
  job_id TEXT NOT NULL REFERENCES board_jobs(id),
  closing_at TEXT NOT NULL,
  sent_at TEXT NOT NULL,
  PRIMARY KEY (job_id, closing_at)
);
