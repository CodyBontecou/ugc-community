-- Brand submissions carry structured terms and non-blocking review flags.
-- submission_terms: JSON of the structured form (pay, deliverables, eligibility, usage), NULL for older rows.
-- review_flags: JSON array of { code, message } computed at submission, never shown to creators.
ALTER TABLE board_jobs ADD COLUMN company_website TEXT;
ALTER TABLE board_jobs ADD COLUMN submission_terms TEXT;
ALTER TABLE board_jobs ADD COLUMN review_flags TEXT NOT NULL DEFAULT '[]';
