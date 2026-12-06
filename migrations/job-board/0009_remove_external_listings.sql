-- External (scraped) listings ended when Subscrape stopped exporting on 2026-10-26; every listing is now posted by a brand.
-- Drops the source-capture tables and the board_jobs columns only external listings used:
-- source_kind, source_key, source_url, source_published_at, captured_at.
-- board_jobs is rebuilt because SQLite can't drop a UNIQUE column (source_key).
-- Order matters: the rows are stashed, the old table dropped, and the rows inserted into the new table afterwards.
-- Dropping board_jobs leaves board_applications rows dangling (a deferred violation); inserting their parent rows
-- again is what clears it. Creating the new table first and renaming it in does not, and D1 rolls the file back.
-- Only direct rows are kept (production had no external rows); if an external row were still referenced by
-- board_applications, the violation would remain and the whole migration would roll back.
PRAGMA defer_foreign_keys = true;

CREATE TABLE board_jobs_stash AS SELECT * FROM board_jobs WHERE source_kind='direct';
DROP TABLE board_jobs;

CREATE TABLE board_jobs (
  id TEXT PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'pending_review' CHECK(status IN ('pending_review','published','rejected','closed')),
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
  review_flags TEXT NOT NULL DEFAULT '[]'
);

INSERT INTO board_jobs (id, status, campaign_key, company, title, description, compensation_type, compensation_text, cash_amount,
  deliverables, eligibility, usage_rights, application_url, application_email, closing_at, verified_at, review_notes,
  submitter_user_id, submitter_email, created_at, updated_at, published_at, featured_paid_at, featured_until, featured_checkout_id,
  featured_payment_intent, featured_amount_cents, featured_refunded_at, company_website, submission_terms, review_flags)
SELECT id, status, campaign_key, company, title, description, compensation_type, compensation_text, cash_amount,
  deliverables, eligibility, usage_rights, application_url, application_email, closing_at, verified_at, review_notes,
  submitter_user_id, submitter_email, created_at, updated_at, published_at, featured_paid_at, featured_until, featured_checkout_id,
  featured_payment_intent, featured_amount_cents, featured_refunded_at, company_website, submission_terms, review_flags
FROM board_jobs_stash;
DROP TABLE board_jobs_stash;

CREATE INDEX board_jobs_public ON board_jobs(status, published_at);
CREATE INDEX board_jobs_owner_created ON board_jobs(submitter_user_id, created_at);
CREATE INDEX board_jobs_featured ON board_jobs(featured_until);

DROP TABLE board_sources;
DROP TABLE board_observations;
DROP TABLE board_imports;
DROP TABLE board_import_errors;
DROP TABLE board_sync_state;
DROP TABLE board_validation_window;
DROP TABLE board_qualifications;
