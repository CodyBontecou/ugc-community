-- Admin alerts for flagged invites: record how severe the last alert was (1 = score flag, 2 = Jev recommends stopping)
-- and a short claim, so overlapping or retried runs send one email per flagged state.
ALTER TABLE board_invite_reviews ADD COLUMN notified_severity INTEGER NOT NULL DEFAULT 0;
ALTER TABLE board_invite_reviews ADD COLUMN notify_claimed_at TEXT;
UPDATE board_invite_reviews SET notified_severity = CASE WHEN json_extract(answers_json, '$.recommendation.choice') = 'spam' THEN 2 ELSE 1 END
  WHERE notified_at IS NOT NULL;
