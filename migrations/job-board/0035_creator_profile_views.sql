-- creator_profile_view events carry the creator's public slug; per-creator view counts look them up by it.
CREATE INDEX IF NOT EXISTS analytics_events_creator_time ON analytics_events(json_extract(properties, '$.creator'), received_at);
