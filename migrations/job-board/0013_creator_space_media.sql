-- Images creators upload for their custom space, and thumbnails saved for video cards (lib/job-board/space-media.ts).
-- Files live in the CREATOR_MEDIA R2 bucket under space-media/<id>.<ext> and are served at /space-media/<id>.<ext>.
-- kind is 'upload' (counts toward the creator's image limit) or 'video_thumb' (managed by the video cards).
CREATE TABLE IF NOT EXISTS creator_space_media (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('upload', 'video_thumb')),
  file TEXT NOT NULL,
  original_name TEXT NOT NULL,
  content_type TEXT NOT NULL,
  size INTEGER NOT NULL,
  source_url TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS creator_space_media_user ON creator_space_media(user_id, kind, created_at);

-- Video links in a space, resolved on save: a JSON object of canonical URL to platform, title and thumbnail file.
ALTER TABLE creator_spaces ADD COLUMN videos_json TEXT NOT NULL DEFAULT '{}';
