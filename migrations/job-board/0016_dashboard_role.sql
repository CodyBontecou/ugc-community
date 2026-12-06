-- Dashboard onboarding: users.role ("creator" | "brand") already exists but defaults to "creator" for everyone, so it
-- can't tell a choice from the default. role_chosen_at (epoch ms) is set when the user picks a side on /dashboard;
-- NULL means they haven't, and the dashboard asks (or infers from their activity, without saving).
ALTER TABLE users ADD COLUMN role_chosen_at INTEGER;
