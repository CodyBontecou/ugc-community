-- Follower counts and recent posts for the social accounts linked in creator profiles (lib/job-board/social-stats).
-- Times are Unix epoch milliseconds. One row per creator and platform; the handle comes from the profile link
CREATE TABLE IF NOT EXISTS creator_social_accounts (
  user_id TEXT NOT NULL,
  platform TEXT NOT NULL CHECK (platform IN ('instagram', 'tiktok', 'youtube')),
  handle TEXT NOT NULL,
  followers INTEGER,
  post_count INTEGER,
  posts_json TEXT,
  profile_fetched_at INTEGER,
  posts_fetched_at INTEGER,
  -- Adaptive refresh interval: halves when a refresh finds new data, doubles when it does not.
  ttl_ms INTEGER NOT NULL DEFAULT 86400000,
  next_due_at INTEGER NOT NULL,
  -- Demand decays with a 7-day half-life from demand_at, and demand_until is when it falls below the refresh threshold.
  demand REAL NOT NULL DEFAULT 0,
  demand_at INTEGER NOT NULL,
  demand_until INTEGER NOT NULL DEFAULT 0,
  fail_count INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'ok' CHECK (status IN ('ok', 'broken')),
  last_error TEXT,
  PRIMARY KEY (user_id, platform)
);
CREATE INDEX IF NOT EXISTS creator_social_due ON creator_social_accounts(status, next_due_at);

-- One row per refresh attempt: cost per day and how often a refresh finds new data.
CREATE TABLE IF NOT EXISTS creator_social_refresh_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  platform TEXT NOT NULL,
  at INTEGER NOT NULL,
  credits INTEGER NOT NULL,
  outcome TEXT NOT NULL CHECK (outcome IN ('changed', 'unchanged', 'not_found', 'error')),
  detail TEXT
);
CREATE INDEX IF NOT EXISTS creator_social_refresh_log_at ON creator_social_refresh_log(at);

-- Profiles saved before this migration have no account rows yet; the refresh cron backfills rows where this is NULL.
ALTER TABLE board_creator_profiles ADD COLUMN social_synced_at INTEGER;
