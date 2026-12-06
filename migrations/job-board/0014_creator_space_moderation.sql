-- Moderation for creator custom spaces (lib/job-board/space-moderation.ts).
-- Reports from anyone viewing a space. reporter_key is "user:<id>" for signed-in reporters, otherwise a salted
-- hash of the IP address, used only to count each reporter once. Times are Unix epoch milliseconds.
CREATE TABLE IF NOT EXISTS creator_space_reports (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  reporter_key TEXT NOT NULL,
  reporter_user_id TEXT,
  reason TEXT NOT NULL CHECK (reason IN ('scam', 'impersonation', 'offensive', 'spam', 'other')),
  details TEXT NOT NULL DEFAULT '',
  page TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  resolved_at INTEGER,
  resolution TEXT CHECK (resolution IN ('dismissed', 'hidden'))
);
CREATE UNIQUE INDEX IF NOT EXISTS creator_space_reports_once ON creator_space_reports(user_id, reporter_key) WHERE resolved_at IS NULL;
CREATE INDEX IF NOT EXISTS creator_space_reports_open ON creator_space_reports(resolved_at, user_id);

-- 'hidden' spaces are not shown publicly. moderation_note is shown to the creator. review_requested_at is set
-- when the creator saves changes to a hidden space, which puts it back in the admin queue.
ALTER TABLE creator_spaces ADD COLUMN moderation TEXT NOT NULL DEFAULT 'ok' CHECK (moderation IN ('ok', 'hidden'));
ALTER TABLE creator_spaces ADD COLUMN moderation_note TEXT;
ALTER TABLE creator_spaces ADD COLUMN moderated_at INTEGER;
ALTER TABLE creator_spaces ADD COLUMN review_requested_at INTEGER;
