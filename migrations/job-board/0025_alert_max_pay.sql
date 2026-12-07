-- Job alerts keep the feed's maximum pay as well as its minimum (the pay slider, lib/job-board/pay.ts).
-- Guaranteed pay per video in approximate USD; NULL means no upper limit. Existing alerts keep NULL.
ALTER TABLE board_alerts ADD COLUMN max_pay INTEGER;
