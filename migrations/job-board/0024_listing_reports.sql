-- Emails to the account that posted a listing (lib/job-board/listing-reports.ts): a stats report 7 days after it went
-- live, and 14 days after, a question whether they hired someone through ugc.community. One row per listing records what
-- was sent and the answer. Opt-outs are per account and stop both emails for all of its listings.
CREATE TABLE board_listing_reports (
  job_id TEXT PRIMARY KEY,
  stats_sent_at TEXT,
  outcome_sent_at TEXT,
  outcome TEXT CHECK (outcome IN ('hired', 'not_yet', 'no')),
  outcome_at TEXT
);
CREATE TABLE board_report_optouts (
  user_id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL
);
