-- "Needs changes" clarifications (pnpm db:jobs:clarification-report). Read-only.
-- sent = emailed to the brand, answered = the brand resubmitted, published_after_answer = published after that answer.
SELECT COUNT(*) AS asked,
  COALESCE(SUM(c.sent_at IS NOT NULL), 0) AS sent,
  COALESCE(SUM(c.answered_at IS NOT NULL), 0) AS answered,
  COALESCE(SUM(c.answered_at IS NOT NULL AND j.status='published' AND j.published_at >= c.answered_at), 0) AS published_after_answer,
  COALESCE(SUM(c.outcome='expired'), 0) AS expired,
  COALESCE(SUM(c.answered_at IS NULL AND c.outcome IS NULL), 0) AS open
FROM board_job_clarifications c LEFT JOIN board_jobs j ON j.id = c.job_id;

-- The same by round and by who asked (admin or agent).
SELECT c.round, CASE WHEN c.created_by = 'agent' THEN 'agent' ELSE 'admin' END AS asked_by, COUNT(*) AS asked,
  COALESCE(SUM(c.sent_at IS NOT NULL), 0) AS sent,
  COALESCE(SUM(c.answered_at IS NOT NULL), 0) AS answered,
  COALESCE(SUM(c.answered_at IS NOT NULL AND j.status='published' AND j.published_at >= c.answered_at), 0) AS published_after_answer
FROM board_job_clarifications c LEFT JOIN board_jobs j ON j.id = c.job_id GROUP BY 1, 2 ORDER BY 1, 2;
