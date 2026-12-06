-- Creator spotlight in the Monday jobs email (redesign canvas: EmailMessages "CREATOR SPOTLIGHT").
-- One per edition (the Monday it goes out, YYYY-MM-DD UTC), chosen by an administrator from creators listed in the
-- /ugc-creators directory. consented_at records that the creator agreed to be featured; a spotlight can't be saved
-- without it. The email shows the creator's public profile (name, niches, link) plus the blurb written here, and only
-- while the creator is still listed in the directory.
CREATE TABLE email_spotlights (
  edition TEXT PRIMARY KEY NOT NULL,
  creator_user_id TEXT NOT NULL,
  blurb TEXT NOT NULL,
  consented_at TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL
);
