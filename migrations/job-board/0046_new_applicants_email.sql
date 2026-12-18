-- "Applicants are waiting" email (lib/job-board/applicants-email.ts): brings a listing's poster back to the applicant
-- inbox when quick-apply applications have waited a day without them opening it. applicants_email_at is when the last
-- one was claimed for this listing (at most one every 3 days, and only for applications that came in after it).
ALTER TABLE board_jobs ADD COLUMN applicants_email_at TEXT;

-- One row per email sent, for measurement: did the poster open the inbox (board_applications.brand_viewed_at) within
-- 3 days of it? unseen = applications waiting when it was sent.
CREATE TABLE IF NOT EXISTS board_applicants_emails (
  job_id TEXT NOT NULL REFERENCES board_jobs(id),
  sent_at TEXT NOT NULL,
  unseen INTEGER NOT NULL,
  PRIMARY KEY (job_id, sent_at)
);
