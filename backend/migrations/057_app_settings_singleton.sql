-- 057_app_settings_singleton.sql
-- Repair the singleton app_settings row and recreate the unique index that
-- 023 tried to create (it was silently skipped after duplicate rows existed).

BEGIN;

DELETE FROM app_settings
WHERE id <> (SELECT MIN(id) FROM app_settings);

CREATE UNIQUE INDEX IF NOT EXISTS app_settings_singleton_key
  ON app_settings ((true));

COMMIT;
