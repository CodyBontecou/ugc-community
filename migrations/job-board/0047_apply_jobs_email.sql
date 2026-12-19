-- "Email me new jobs every Monday" on the quick-apply form (lib/email-list/apply-opt-in.ts): a signed-out creator's
-- choice waits on their draft until the confirm link sends the application, then subscribes them (the link proved the
-- address, so no separate confirmation email). 0 = not ticked.
ALTER TABLE board_application_drafts ADD COLUMN jobs_email INTEGER NOT NULL DEFAULT 0;
