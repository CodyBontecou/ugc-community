-- A brand's changes to a live listing (lib/job-board/listing-edits.ts, docs/job-board.md "Editing a live listing").
-- An edit is its own board_jobs row pointing at the live one, so it goes through the same review queue while the live
-- listing stays up as it is. It is never published itself: approving copies it onto the live row and closes it.
ALTER TABLE board_jobs ADD COLUMN edit_of TEXT;
-- When an edit was approved and copied onto its listing. NULL on listings, and on edits rejected, withdrawn or waiting.
ALTER TABLE board_jobs ADD COLUMN edit_applied_at TEXT;
CREATE INDEX board_jobs_edit_of ON board_jobs(edit_of, created_at) WHERE edit_of IS NOT NULL;
-- One open edit per listing: editing again updates it.
CREATE UNIQUE INDEX board_jobs_one_open_edit ON board_jobs(edit_of) WHERE edit_of IS NOT NULL AND status IN ('pending_review','needs_changes');
