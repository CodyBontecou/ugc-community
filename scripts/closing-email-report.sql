-- "Your listing closes soon" reminders (pnpm db:jobs:closing-email-report). Read-only.
-- extended = the listing's closing date is now later than the one the reminder was sent for.
SELECT COUNT(*) AS sent,
  COALESCE(SUM(j.closing_at > e.closing_at), 0) AS extended,
  ROUND(100.0 * COALESCE(SUM(j.closing_at > e.closing_at), 0) / MAX(COUNT(*), 1), 1) AS extended_pct
FROM board_closing_emails e JOIN board_jobs j ON j.id = e.job_id
WHERE e.sent_at < datetime('now', '-2 days');

-- By week sent (reminders from the last two days are left out above: their brands may still extend).
SELECT strftime('%Y-%W', e.sent_at) AS week, COUNT(*) AS sent, COALESCE(SUM(j.closing_at > e.closing_at), 0) AS extended
FROM board_closing_emails e JOIN board_jobs j ON j.id = e.job_id GROUP BY 1 ORDER BY 1 DESC LIMIT 12;
