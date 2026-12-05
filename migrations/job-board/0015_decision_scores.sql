-- Shadow scores from a decision model (Jev via OpenRouter; lib/job-board/decision-shadow.ts). Nothing reads these to
-- publish, reject or hide anything: they are stored next to the agent's and admins' decisions so the two can be
-- compared before any threshold is trusted. One row per listing (scored once, at submission) and per reported space
-- (rescored at each new first report). Times are Unix epoch milliseconds.
CREATE TABLE IF NOT EXISTS decision_scores (
  subject_type TEXT NOT NULL CHECK (subject_type IN ('job', 'space')),
  subject_id TEXT NOT NULL,
  model TEXT,
  answers_json TEXT,
  error TEXT,
  attempts INTEGER NOT NULL DEFAULT 1,
  cost REAL,
  latency_ms INTEGER,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (subject_type, subject_id)
);
