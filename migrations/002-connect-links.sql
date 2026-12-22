-- 2026-11-30: Trail Life Connect document links (run once on databases created before this date).
ALTER TABLE meetings ADD COLUMN connect_event_url TEXT;   -- Connect event page (…/calendar/update/<id>?tab=lessons)
ALTER TABLE roles ADD COLUMN activity_plan_url TEXT;      -- lesson role only: Connect "Download activity plan" getdoc link
ALTER TABLE roles ADD COLUMN helps_url TEXT;              -- lesson role only: Connect "Download helps docs" getdoc link
