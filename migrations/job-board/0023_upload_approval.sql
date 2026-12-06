-- Uploaded portfolio videos wait for an admin before they show anywhere (lib/job-board/upload-review.ts).
-- Links are not queued: they play on their own platform. Times are Unix epoch milliseconds. Additive only.
--
-- approved_at / approved_by: an admin approved the upload. A rejected upload is hidden instead (hidden_at, hidden_note).
-- ai_review_json: the decision model's answers on sampled frames ({ model, answers, cost, frames, reviewedAt }). Admins
--   see it next to the video; nothing is approved or rejected because of it. ai_review_error / ai_review_attempts: the
--   last failure, retried by the cron up to 3 times.
-- review_notified_at: when admins were emailed that the upload is waiting.
ALTER TABLE creator_portfolio_items ADD COLUMN approved_at INTEGER;
ALTER TABLE creator_portfolio_items ADD COLUMN approved_by TEXT;
ALTER TABLE creator_portfolio_items ADD COLUMN ai_review_json TEXT;
ALTER TABLE creator_portfolio_items ADD COLUMN ai_review_error TEXT;
ALTER TABLE creator_portfolio_items ADD COLUMN ai_review_attempts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE creator_portfolio_items ADD COLUMN review_notified_at INTEGER;
CREATE INDEX IF NOT EXISTS creator_portfolio_items_approval ON creator_portfolio_items(kind, stream_status, approved_at, hidden_at);
