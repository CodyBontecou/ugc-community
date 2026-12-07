-- Clicks through /go/<jobId> to a listing's own application site, counted on the server (lib/job-board/apply-clicks.ts).
-- One row per listing and local day (America/Puerto_Rico, UTC-4, as in the analytics reports). Nothing about the
-- visitor is stored: no cookie, IP, user agent or session. Bots and prefetches are not counted.
CREATE TABLE board_apply_clicks (
  job_id TEXT NOT NULL,
  day TEXT NOT NULL,
  clicks INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (job_id, day)
);
