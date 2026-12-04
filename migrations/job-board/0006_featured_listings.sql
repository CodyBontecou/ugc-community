-- Paid "featured listing" upgrade for direct submissions.
-- featured_until is set when a paid listing is published (or when payment
-- arrives for an already published listing) and drives feed ordering.
ALTER TABLE board_jobs ADD COLUMN featured_paid_at TEXT;
ALTER TABLE board_jobs ADD COLUMN featured_until TEXT;
ALTER TABLE board_jobs ADD COLUMN featured_checkout_id TEXT;
ALTER TABLE board_jobs ADD COLUMN featured_payment_intent TEXT;
-- Price actually paid; pricing is dynamic, so it differs between listings.
ALTER TABLE board_jobs ADD COLUMN featured_amount_cents INTEGER;
ALTER TABLE board_jobs ADD COLUMN featured_refunded_at TEXT;
CREATE INDEX IF NOT EXISTS board_jobs_featured ON board_jobs(featured_until);
