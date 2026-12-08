-- Creator nudge emails (lib/job-board/creator-nudges.ts): two one-time emails to creators.
-- "profile": 3 days after sign-up, to an account that hasn't saved a creator profile (and isn't a brand).
-- "showcase": 3 days after the profile was first saved, when it still has no photo or no portfolio videos.
-- A row is claimed (inserted) before sending, so overlapping cron runs never send twice, and deleted if the send fails.
-- Numbered 0033 because 0032 is taken by the listing results email branch. Additive only.
CREATE TABLE IF NOT EXISTS creator_nudges (
  user_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('profile', 'showcase')),
  sent_at TEXT NOT NULL,
  PRIMARY KEY (user_id, kind)
);

-- Accounts that turned these emails off (the footer link, or a mail provider's one-click unsubscribe).
CREATE TABLE IF NOT EXISTS creator_nudge_optouts (
  user_id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL
);

-- When a profile was first saved. updated_at changes on every save, so it can't say how old a profile is.
-- Existing profiles get their last save, the closest value there is.
ALTER TABLE board_creator_profiles ADD COLUMN created_at TEXT;
UPDATE board_creator_profiles SET created_at=updated_at WHERE created_at IS NULL;
