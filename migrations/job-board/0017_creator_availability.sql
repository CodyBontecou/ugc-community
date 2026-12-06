-- A creator's availability calendar (redesign: AvailabilityEditor / AvailabilityShared).
-- One row per creator. Hours are minutes after midnight in the creator's own time zone.
--   weekly_json:    7 entries, Monday first; each null (away that weekday) or [start, end].
--   days_json:      { "YYYY-MM-DD": "open" | "limited" | "booked" | "away" } for the days they painted.
--   overrides_json: { "YYYY-MM-DD": [[start, end], ...] } for open/limited days with their own hours.
-- shared = 1 shows the calendar on their profile and at its own link. Brands never see booked vs away:
-- both read as unavailable, and the public view drops the reason before it leaves the server.
CREATE TABLE board_creator_availability (
  user_id TEXT PRIMARY KEY NOT NULL,
  timezone TEXT NOT NULL,
  weekly_json TEXT NOT NULL,
  days_json TEXT NOT NULL DEFAULT '{}',
  overrides_json TEXT NOT NULL DEFAULT '{}',
  capacity INTEGER NOT NULL DEFAULT 2,
  convert_times INTEGER NOT NULL DEFAULT 1,
  shared INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);
