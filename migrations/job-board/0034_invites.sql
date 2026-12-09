-- Invite to apply: a brand with a live listing invites a listed creator, who gets one email from ugc.community.
-- The brand never sees the creator's address. Rows are queued (send_after) so a creator gets at most 3 a week.
CREATE TABLE IF NOT EXISTS board_invites (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL REFERENCES board_jobs(id) ON DELETE CASCADE,
  creator_user_id TEXT NOT NULL,
  brand_user_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  send_after TEXT NOT NULL,
  -- Set before sending (claim) and kept when the provider accepted it, cleared again when the send failed.
  sent_at TEXT,
  failed_at TEXT,
  reported_at TEXT,
  report_reason TEXT,
  UNIQUE (job_id, creator_user_id)
);
CREATE INDEX IF NOT EXISTS board_invites_due ON board_invites (sent_at, send_after);
CREATE INDEX IF NOT EXISTS board_invites_creator ON board_invites (creator_user_id, sent_at);

-- A listed creator can turn invites off (on by default for listed creators, owner decision 2026-12-08).
ALTER TABLE board_creator_profiles ADD COLUMN invites_off INTEGER NOT NULL DEFAULT 0;

-- Brands an admin stopped from inviting.
CREATE TABLE IF NOT EXISTS board_invite_blocks (
  user_id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  reason TEXT
);

-- Jev's spam check of a listing's invites. It never blocks anything: a flag emails the admins once per listing.
CREATE TABLE IF NOT EXISTS board_invite_reviews (
  job_id TEXT PRIMARY KEY,
  invites_reviewed INTEGER NOT NULL,
  model TEXT,
  answers_json TEXT,
  error TEXT,
  spam_score REAL,
  flagged INTEGER NOT NULL DEFAULT 0,
  notified_at TEXT,
  reviewed_at TEXT NOT NULL
);
