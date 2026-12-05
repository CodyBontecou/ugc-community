-- Creator custom space: one optional HTML/CSS section per creator, under their profile card
-- (lib/job-board/profile-space.ts). html and css are stored sanitized. updated_at is Unix epoch milliseconds.
-- Numbered 0012 so it does not collide with 0011 on the social-stats branch.
CREATE TABLE IF NOT EXISTS creator_spaces (
  user_id TEXT PRIMARY KEY,
  html TEXT NOT NULL,
  css TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1,
  updated_at INTEGER NOT NULL
);
