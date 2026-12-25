-- One reminder to confirm a list sign-up (lib/email-list/confirm-reminder.ts).
--   confirm_remind_at:        when the reminder is due (a day after the confirmation email). NULL = none due. Only
--                             sign-ups whose confirmation email said a reminder may follow get one, so rows from
--                             before this migration stay NULL: that email promised not to write again.
--   confirm_reminder_hash:    SHA-256 of the reminder's own confirm link. The first email's link keeps working too.
--   confirm_reminder_sent_at: when it was sent. An address gets at most one reminder per list, ever.
ALTER TABLE email_subscribers ADD COLUMN confirm_remind_at TEXT;
ALTER TABLE email_subscribers ADD COLUMN confirm_reminder_hash TEXT;
ALTER TABLE email_subscribers ADD COLUMN confirm_reminder_sent_at TEXT;
CREATE INDEX IF NOT EXISTS email_subscribers_remind ON email_subscribers(confirm_remind_at) WHERE confirm_remind_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS email_subscribers_reminder_hash ON email_subscribers(confirm_reminder_hash);
