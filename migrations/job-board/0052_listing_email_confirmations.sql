-- Addresses a poster has to prove can receive mail before a listing using them goes live (lib/job-board/listing-emails.ts).
-- One row per account and address. The poster's own verified sign-in email never needs one.
CREATE TABLE board_email_confirmations (
  user_id TEXT NOT NULL,
  email TEXT NOT NULL,
  code_hash TEXT,
  code_expires_at TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  sent_at TEXT NOT NULL,
  day_started_at TEXT NOT NULL,
  day_sends INTEGER NOT NULL DEFAULT 1,
  confirmed_at TEXT,
  owner_reminded_at TEXT,
  PRIMARY KEY (user_id, email)
);
CREATE INDEX board_email_confirmations_email ON board_email_confirmations(email);
-- An approval given before the addresses were confirmed: the review as sent, applied when they are.
CREATE TABLE board_held_approvals (
  job_id TEXT PRIMARY KEY,
  job_updated_at TEXT NOT NULL,
  review_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);
