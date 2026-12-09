-- Example videos a brand links on /post-job (lib/job-board/example-videos.ts): a JSON array of
-- {url, platform, title, file, note}, up to 3. NULL when there are none. Purely additive.
ALTER TABLE board_jobs ADD COLUMN example_videos TEXT;
