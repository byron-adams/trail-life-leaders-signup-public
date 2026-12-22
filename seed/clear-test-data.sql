-- Remove all TEST data before go-live (keeps tables and the info-only events).
DELETE FROM slots;
DELETE FROM roles;
DELETE FROM meetings;
DELETE FROM leaders;
DELETE FROM webhook_log;
DELETE FROM sqlite_sequence WHERE name IN ('slots','roles','meetings','leaders','webhook_log');
