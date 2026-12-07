-- Company logos (lib/job-board/company-logos.ts). Additive only.
-- Files live in the CREATOR_MEDIA R2 bucket under company-logos/<id>.<ext> and are served at /company-logos/<file>.
-- board_company_logos records who uploaded each file, so a listing can only use its poster's own uploads,
-- and caps uploads per account per day.
CREATE TABLE IF NOT EXISTS board_company_logos (
  file TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  size INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS board_company_logos_user ON board_company_logos(user_id, created_at);

-- The logo shown next to the company name. Reviewed with the listing before it is published.
ALTER TABLE board_jobs ADD COLUMN company_logo TEXT;
