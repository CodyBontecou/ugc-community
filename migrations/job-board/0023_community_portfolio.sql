-- Community phase 1 (docs/specs/phase-1-portfolio-and-verified-work.md): portfolio items, verified work and reports.
-- Times are Unix epoch milliseconds. Additive only.

-- A creator's portfolio: video links (lib/job-board/space-video.ts platforms) and videos uploaded to Cloudflare Stream.
-- media_file is a thumbnail in the CREATOR_MEDIA bucket under portfolio-media/ (links only; Stream makes its own).
-- hidden_at is set by moderation: a hidden item is shown only to its owner, with hidden_note.
CREATE TABLE IF NOT EXISTS creator_portfolio_items (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('link', 'upload')),
  url TEXT,
  platform TEXT,
  stream_id TEXT UNIQUE,
  stream_status TEXT CHECK (stream_status IN ('uploading', 'processing', 'ready', 'failed')),
  duration_s REAL,
  media_file TEXT,
  title TEXT NOT NULL,
  formats_json TEXT NOT NULL DEFAULT '[]',
  made_for TEXT,
  featured INTEGER NOT NULL DEFAULT 0,
  position INTEGER NOT NULL,
  hidden_at INTEGER,
  hidden_note TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS creator_portfolio_items_user ON creator_portfolio_items(user_id, position);
CREATE INDEX IF NOT EXISTS creator_portfolio_items_stream ON creator_portfolio_items(stream_status, updated_at);

-- Verified work: a creator asks the address that received their application whether it hired them.
-- token_hash is the SHA-256 of the brand's link token, reminder_token_hash the one in the day-7 reminder; both work.
-- The status decides whether a link still works.
CREATE TABLE IF NOT EXISTS board_collabs (
  id TEXT PRIMARY KEY,
  application_id TEXT NOT NULL UNIQUE REFERENCES board_applications(id),
  user_id TEXT NOT NULL,
  job_id TEXT NOT NULL,
  company TEXT NOT NULL,
  job_title TEXT NOT NULL,
  recipient TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('requested', 'confirmed', 'declined', 'expired', 'withdrawn', 'revoked')),
  creator_note TEXT,
  token_hash TEXT NOT NULL UNIQUE,
  reminder_token_hash TEXT UNIQUE,
  expires_at INTEGER NOT NULL,
  reminded_at INTEGER,
  decided_at INTEGER,
  testimonial TEXT,
  testimonial_name TEXT,
  testimonial_role TEXT,
  show_company INTEGER NOT NULL DEFAULT 1,
  hidden_by_creator INTEGER NOT NULL DEFAULT 0,
  portfolio_item_id TEXT,
  revoked_note TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS board_collabs_user ON board_collabs(user_id, status);
CREATE INDEX IF NOT EXISTS board_collabs_open ON board_collabs(status, created_at);

-- Reports on community content: a portfolio item, a testimonial (a confirmed collab), a confirmation request, or a
-- creator's profile photo and header (profile_images, subject_id = the creator's user id; see 0026).
-- reporter_key works as in creator_space_reports. resolved_by is the admin's email.
CREATE TABLE IF NOT EXISTS community_reports (
  id TEXT PRIMARY KEY,
  subject_type TEXT NOT NULL CHECK (subject_type IN ('portfolio_item', 'testimonial', 'collab_request', 'profile_images')),
  subject_id TEXT NOT NULL,
  owner_user_id TEXT NOT NULL,
  reporter_key TEXT NOT NULL,
  reporter_user_id TEXT,
  reason TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  resolved_at INTEGER,
  resolution TEXT,
  resolved_by TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS community_reports_once ON community_reports(subject_type, subject_id, reporter_key) WHERE resolved_at IS NULL;
CREATE INDEX IF NOT EXISTS community_reports_open ON community_reports(resolved_at, created_at);
