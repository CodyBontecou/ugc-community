-- Featured spots per listing: a brand can buy more than one place in the rail (owner decision 2026-12-07).
-- Every existing featured listing holds one spot. featured_amount_cents stays the total paid for all of them.
ALTER TABLE board_jobs ADD COLUMN featured_spots INTEGER NOT NULL DEFAULT 1;
