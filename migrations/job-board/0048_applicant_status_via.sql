-- Where the brand set brand_status from: 'email' (the Shortlist / Not a fit / Hired buttons in the application email,
-- lib/job-board/applicant-status-links.ts) or 'inbox' (the applicant inbox). NULL = never labelled, or labelled before
-- this column. An 'email' label also proves that application email reached someone.
ALTER TABLE board_applications ADD COLUMN brand_status_via TEXT CHECK (brand_status_via IN ('email','inbox'));
