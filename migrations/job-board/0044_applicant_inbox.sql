-- Applicant inbox (docs/job-board.md, "Applicant inbox"): the brand that posted a listing sees its quick-apply
-- applications on ugc.community and sorts them. The email to the brand still goes out as before.
-- brand_status: the poster's own label for an application; brand_status_at: when it was last set.
-- brand_viewed_at: when the poster first had the application in front of them in the inbox (admins don't count),
-- to measure whether brands use the inbox at all.
ALTER TABLE board_applications ADD COLUMN brand_status TEXT NOT NULL DEFAULT 'new' CHECK (brand_status IN ('new','shortlisted','not_a_fit','hired'));
ALTER TABLE board_applications ADD COLUMN brand_status_at TEXT;
ALTER TABLE board_applications ADD COLUMN brand_viewed_at TEXT;
