-- "Your featured run ended" email (lib/job-board/featured-ended-email.ts): the featured_until it was claimed for, so
-- each feature window gets one summary after it ends, and a renewed feature gets its own after its new end.
ALTER TABLE board_jobs ADD COLUMN featured_ended_email_for TEXT;
