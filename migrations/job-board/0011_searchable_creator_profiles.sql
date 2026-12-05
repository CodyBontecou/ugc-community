-- Creators can opt in to a searchable profile: listed in the /ugc-creators directory, in its sitemap, and open to
-- search engines. Off by default; quick-apply profiles otherwise stay reachable only by their share link (noindex).
-- public_slug is the profile's public URL (/ugc-creators/<slug>), set on first opt-in and kept, so links stay valid.
ALTER TABLE board_creator_profiles ADD COLUMN searchable INTEGER NOT NULL DEFAULT 0;
ALTER TABLE board_creator_profiles ADD COLUMN public_slug TEXT;
ALTER TABLE board_creator_profiles ADD COLUMN searchable_changed_at TEXT;
CREATE UNIQUE INDEX board_creator_profiles_public_slug ON board_creator_profiles(public_slug);
CREATE INDEX board_creator_profiles_searchable ON board_creator_profiles(searchable, updated_at);
