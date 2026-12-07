-- "Needs changes": a reviewer can ask a brand specific questions about its listing (status needs_changes), and the
-- brand fixes the listing and resubmits it. board_jobs.status has a CHECK constraint that SQLite can't alter in
-- place, so board_jobs is rebuilt with the new value allowed, the same way 0009 did it (same columns, same indexes,
-- every row kept). Code that is live until the deploy never writes needs_changes, so it keeps working.
-- Order matters: stash the rows, drop the old table, create the new one, put the rows back (see 0009 for why).
PRAGMA defer_foreign_keys = true;

CREATE TABLE board_jobs_stash AS SELECT * FROM board_jobs;
DROP TABLE board_jobs;

CREATE TABLE board_jobs (
  id TEXT PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'pending_review' CHECK(status IN ('pending_review','needs_changes','published','rejected','closed')),
  campaign_key TEXT UNIQUE,
  company TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  compensation_type TEXT NOT NULL DEFAULT 'unspecified',
  compensation_text TEXT NOT NULL DEFAULT '',
  cash_amount REAL,
  deliverables TEXT NOT NULL DEFAULT '',
  eligibility TEXT NOT NULL DEFAULT '',
  usage_rights TEXT NOT NULL DEFAULT '',
  application_url TEXT NOT NULL DEFAULT '',
  application_email TEXT,
  closing_at TEXT,
  verified_at TEXT,
  review_notes TEXT NOT NULL DEFAULT '',
  submitter_user_id TEXT,
  submitter_email TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  published_at TEXT,
  featured_paid_at TEXT,
  featured_until TEXT,
  featured_checkout_id TEXT,
  featured_payment_intent TEXT,
  featured_amount_cents INTEGER,
  featured_refunded_at TEXT,
  company_website TEXT,
  submission_terms TEXT,
  review_flags TEXT NOT NULL DEFAULT '[]',
  applicant_countries TEXT,
  pay_per_video_usd REAL,
  highlight_until TEXT,
  bump_until TEXT,
  bumped_at TEXT,
  company_slug TEXT,
  terms_inferred_at TEXT
);

INSERT INTO board_jobs (id, status, campaign_key, company, title, description, compensation_type, compensation_text, cash_amount,
  deliverables, eligibility, usage_rights, application_url, application_email, closing_at, verified_at, review_notes,
  submitter_user_id, submitter_email, created_at, updated_at, published_at, featured_paid_at, featured_until, featured_checkout_id,
  featured_payment_intent, featured_amount_cents, featured_refunded_at, company_website, submission_terms, review_flags,
  applicant_countries, pay_per_video_usd, highlight_until, bump_until, bumped_at, company_slug, terms_inferred_at)
SELECT id, status, campaign_key, company, title, description, compensation_type, compensation_text, cash_amount,
  deliverables, eligibility, usage_rights, application_url, application_email, closing_at, verified_at, review_notes,
  submitter_user_id, submitter_email, created_at, updated_at, published_at, featured_paid_at, featured_until, featured_checkout_id,
  featured_payment_intent, featured_amount_cents, featured_refunded_at, company_website, submission_terms, review_flags,
  applicant_countries, pay_per_video_usd, highlight_until, bump_until, bumped_at, company_slug, terms_inferred_at
FROM board_jobs_stash;
DROP TABLE board_jobs_stash;

CREATE INDEX board_jobs_public ON board_jobs(status, published_at);
CREATE INDEX board_jobs_owner_created ON board_jobs(submitter_user_id, created_at);
CREATE INDEX board_jobs_featured ON board_jobs(featured_until);
CREATE INDEX board_jobs_company_slug ON board_jobs(company_slug, status);

-- The audit trail of questions asked about a listing: at most 2 rounds each (enforced in lib/job-board/clarifications.ts).
-- questions is JSON [{"field","message"}]. sent_at is set when the email went out, answered_at when the brand
-- resubmitted, outcome says how the round ended (answered, expired, published, rejected, closed) and stays NULL while open.
-- created_by is admin:<user id> or agent. No foreign key, so a later rebuild of board_jobs stays simple.
CREATE TABLE IF NOT EXISTS board_job_clarifications (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL,
  round INTEGER NOT NULL CHECK(round IN (1, 2)),
  questions TEXT NOT NULL,
  created_at TEXT NOT NULL,
  sent_at TEXT,
  answered_at TEXT,
  expires_at TEXT NOT NULL,
  outcome TEXT CHECK(outcome IS NULL OR outcome IN ('answered','expired','published','rejected','closed')),
  created_by TEXT NOT NULL,
  UNIQUE(job_id, round)
);
CREATE INDEX IF NOT EXISTS board_job_clarifications_job ON board_job_clarifications(job_id, created_at);
