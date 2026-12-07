-- Extra rail spots bought for a listing that is already featured (owner decision 2026-12-07). Each purchase runs its
-- own FEATURED_DAYS from payment; the listing's first feature (pin, badge, email) stays on board_jobs.featured_*.
CREATE TABLE IF NOT EXISTS board_featured_spots (
  checkout_id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL REFERENCES board_jobs(id) ON DELETE CASCADE,
  spots INTEGER NOT NULL CHECK (spots >= 1),
  amount_cents INTEGER,
  payment_intent TEXT,
  paid_at TEXT NOT NULL,
  until TEXT NOT NULL,
  refunded_at TEXT
);
CREATE INDEX IF NOT EXISTS board_featured_spots_live ON board_featured_spots(until, job_id) WHERE refunded_at IS NULL;
