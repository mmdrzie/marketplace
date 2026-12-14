-- 067_report_description.sql
BEGIN;
ALTER TABLE reports ADD COLUMN IF NOT EXISTS description TEXT;
COMMIT;
