-- Lets community_reports take reports on a creator's profile photo and header (subject_type 'profile_images',
-- subject_id = the creator's user id; see 0029). 0023 shipped without that value, and SQLite can't change a CHECK in
-- place, so the table is rebuilt with the same columns and its rows copied over. Safe to run where the CHECK already
-- allows it (staging applied an earlier draft of 0023 that did).
CREATE TABLE community_reports_new (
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
INSERT INTO community_reports_new (id, subject_type, subject_id, owner_user_id, reporter_key, reporter_user_id, reason, details, created_at, resolved_at, resolution, resolved_by)
  SELECT id, subject_type, subject_id, owner_user_id, reporter_key, reporter_user_id, reason, details, created_at, resolved_at, resolution, resolved_by FROM community_reports;
DROP TABLE community_reports;
ALTER TABLE community_reports_new RENAME TO community_reports;
CREATE UNIQUE INDEX IF NOT EXISTS community_reports_once ON community_reports(subject_type, subject_id, reporter_key) WHERE resolved_at IS NULL;
CREATE INDEX IF NOT EXISTS community_reports_open ON community_reports(resolved_at, created_at);
