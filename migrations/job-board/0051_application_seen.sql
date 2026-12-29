-- When the brand opened an application on ugc.community, as shown to its creator ("Seen Dec 30").
-- Written only by pages that tell the brand creators can see it (docs/job-board.md, "Seen by the brand"), so opens from
-- before that notice existed stay private: brand_viewed_at keeps those, for measurement only, and is never shown.
ALTER TABLE board_applications ADD COLUMN seen_at TEXT;
