-- Creator brand kit (branding options canvas, option C): a profile photo, a header image and an accent color.
-- Files live in the CREATOR_MEDIA R2 bucket under profile-media/<id>.<ext> and are served at /profile-media/<file>.
-- accent is a preset id from lib/job-board/profile-brand-shared.ts, never a raw color.
-- Images go live at once; *_hidden_at is set when an admin hides one after a report (community_reports,
-- subject_type 'profile_images'), and the page falls back to initials / the default cover. Additive only.
ALTER TABLE board_creator_profiles ADD COLUMN photo_file TEXT;
ALTER TABLE board_creator_profiles ADD COLUMN header_file TEXT;
ALTER TABLE board_creator_profiles ADD COLUMN accent TEXT;
ALTER TABLE board_creator_profiles ADD COLUMN photo_hidden_at INTEGER;
ALTER TABLE board_creator_profiles ADD COLUMN header_hidden_at INTEGER;
