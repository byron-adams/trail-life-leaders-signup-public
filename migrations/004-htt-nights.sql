-- 2026-11-30: tag Thursday meetings that are Hit the Trail nights (shown in trail orange).
ALTER TABLE meetings ADD COLUMN htt_title TEXT;  -- e.g. 'Trinity Aviation Visit'; NULL = regular night
