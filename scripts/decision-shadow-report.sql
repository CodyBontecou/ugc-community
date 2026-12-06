-- Shadow decision-model scores next to what review actually decided (pnpm db:jobs:decision-report).
-- Listings: one row per scored listing with its current status. Compare `recommendation` and the noul probabilities
-- with `status` (published = accepted; rejected = the agent or an admin turned it down).
SELECT j.status, j.company, j.title,
  json_extract(d.answers_json, '$.recommendation.choice') AS recommendation,
  round(json_extract(d.answers_json, '$.scam.noul'), 2) AS scam,
  round(json_extract(d.answers_json, '$.creator_pays.noul'), 2) AS creator_pays,
  round(json_extract(d.answers_json, '$.off_platform.noul'), 2) AS off_platform,
  round(json_extract(d.answers_json, '$.not_a_job.noul'), 2) AS not_a_job,
  d.error, datetime(d.created_at / 1000, 'unixepoch') AS scored_at
FROM decision_scores d JOIN board_jobs j ON j.id = d.subject_id
WHERE d.subject_type = 'job' ORDER BY d.created_at DESC LIMIT 200;

-- Agreement summary: how the model's recommendation lines up with outcomes so far.
SELECT j.status, json_extract(d.answers_json, '$.recommendation.choice') AS recommendation, COUNT(*) AS listings
FROM decision_scores d JOIN board_jobs j ON j.id = d.subject_id
WHERE d.subject_type = 'job' AND d.error IS NULL GROUP BY 1, 2 ORDER BY 1, 2;

-- Reported spaces: the model's view against how admins resolved the reports (hidden or dismissed).
SELECT s.moderation,
  (SELECT group_concat(DISTINCT r.resolution) FROM creator_space_reports r WHERE r.user_id = d.subject_id) AS resolutions,
  json_extract(d.answers_json, '$.violation.choice') AS violation,
  round(json_extract(d.answers_json, '$.severity.score'), 2) AS severity,
  d.error, datetime(d.created_at / 1000, 'unixepoch') AS scored_at
FROM decision_scores d JOIN creator_spaces s ON s.user_id = d.subject_id
WHERE d.subject_type = 'space' ORDER BY d.created_at DESC LIMIT 100;

-- Spend so far (USD, as OpenRouter reports it).
SELECT subject_type, COUNT(*) AS scored, SUM(error IS NOT NULL) AS failed, round(SUM(cost), 6) AS cost_usd, round(AVG(latency_ms)) AS avg_ms
FROM decision_scores GROUP BY 1;
