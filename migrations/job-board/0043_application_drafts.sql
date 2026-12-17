-- "Write first, confirm last" (lib/job-board/application-drafts.ts): a signed-out creator writes a quick-apply
-- application, we keep it here and email one confirm link. The link signs them in (creating the account) and sends it
-- through the usual board_applications path. Nothing reaches the brand before the click. Rows are deleted 7 days after
-- they were last written (expires_at), confirmed or not; the sent application lives on in board_applications.
CREATE TABLE IF NOT EXISTS board_application_drafts (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL REFERENCES board_jobs(id),
  -- Lowercased: the account the confirm link signs in to.
  email TEXT NOT NULL,
  profile_json TEXT NOT NULL,
  message TEXT NOT NULL,
  -- SHA-256 of the confirm link token, the token itself is only in the email.
  token_hash TEXT NOT NULL UNIQUE,
  -- SHA-256 of the client IP with the auth secret, for the per-IP draft limit. Deleted with the row.
  ip_hash TEXT,
  -- Confirm emails sent for this draft (a rewrite sends a new link), capped to stop mail bombing one address.
  sends INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  last_sent_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  -- When the confirm link was used to sign in (once only), and when the application went out.
  claimed_at TEXT,
  confirmed_at TEXT,
  application_id TEXT,
  UNIQUE (job_id, email)
);
CREATE INDEX IF NOT EXISTS board_application_drafts_email ON board_application_drafts(email, created_at);
CREATE INDEX IF NOT EXISTS board_application_drafts_ip ON board_application_drafts(ip_hash, created_at);
CREATE INDEX IF NOT EXISTS board_application_drafts_expiry ON board_application_drafts(expires_at);

-- Counts that outlive the drafts, for measuring write-first apply (scripts and the admin report): drafts written
-- (a rewrite counts again) and drafts confirmed, per UTC day. Nothing about the creator is kept here.
CREATE TABLE IF NOT EXISTS board_application_draft_days (
  day TEXT PRIMARY KEY,
  saved INTEGER NOT NULL DEFAULT 0,
  confirmed INTEGER NOT NULL DEFAULT 0
);
-- Applications sent from a draft (1) rather than by a signed-in creator (0).
ALTER TABLE board_applications ADD COLUMN via_draft INTEGER NOT NULL DEFAULT 0;
