-- Post-a-job drafts (lib/job-board/post-drafts.ts): the job form as a signed-in brand left it. One open draft per
-- account (posted_at IS NULL); after it's posted, the next listing starts a new row.
-- The form saves here a few seconds after typing stops, so the draft opens on any device. A draft untouched for a day
-- gets one "finish your listing" email (reminder_sent_at, claimed before sending, cleared if the send fails).
-- Posting a listing sets posted_at/posted_job_id and clears fields; the row stays so we can count drafts that were
-- finished, with and without the reminder. Fields are cleared after 30 days without a save (the timestamps stay).
CREATE TABLE IF NOT EXISTS board_post_drafts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  fields TEXT,
  company TEXT,
  title TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  reminder_sent_at TEXT,
  posted_at TEXT,
  posted_job_id TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS board_post_drafts_open ON board_post_drafts(user_id) WHERE posted_at IS NULL;
CREATE INDEX IF NOT EXISTS board_post_drafts_due ON board_post_drafts(updated_at) WHERE reminder_sent_at IS NULL AND posted_at IS NULL;

-- Accounts that turned the reminder off (its footer link, or a mail provider's one-click unsubscribe).
CREATE TABLE IF NOT EXISTS board_post_draft_optouts (
  user_id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL
);
