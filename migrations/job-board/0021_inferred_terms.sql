-- Listings without structured terms (saved before the structured brand form) get tags and per-video pay read from
-- their text by lib/job-board/infer.ts, run from the cron. terms_inferred_at marks a listing it has looked at, so each
-- listing is read once and later admin changes to its tags or pay stay.
ALTER TABLE board_jobs ADD COLUMN terms_inferred_at TEXT;
