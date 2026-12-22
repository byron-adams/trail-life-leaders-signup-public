-- 2026-12-01: short display title for no-meeting Thursday banners (easy to change later).
ALTER TABLE meetings ADD COLUMN no_meeting_title TEXT;  -- e.g. '🎄 No Meeting – Christmas Break'; NULL falls back to 'No Meeting'
