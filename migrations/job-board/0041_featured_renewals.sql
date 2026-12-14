-- Featured renewals (lib/job-board/featured.ts, recordRenewal): a brand whose listing was featured pays again for
-- FEATURED_DAYS more. One row per paid checkout, so Stripe's webhook retries are no-ops. A renewal starts when the running
-- feature ends (or at payment, if it had already ended) and moves board_jobs.featured_until to its own end.
-- previous_until is where the feature ended before this renewal, so reports can still find the first window.
CREATE TABLE board_featured_renewals (
  checkout_id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL REFERENCES board_jobs(id),
  amount_cents INTEGER,
  payment_intent TEXT,
  paid_at TEXT NOT NULL,
  previous_until TEXT,
  starts_at TEXT NOT NULL,
  until TEXT NOT NULL,
  refunded_at TEXT
);
CREATE INDEX board_featured_renewals_job ON board_featured_renewals(job_id);

-- Renewal reminder email (lib/job-board/renewal-email.ts): the featured_until it was sent for, so each feature window
-- gets one reminder and a renewed feature gets its own when it nears its new end.
ALTER TABLE board_jobs ADD COLUMN featured_renewal_email_for TEXT;
