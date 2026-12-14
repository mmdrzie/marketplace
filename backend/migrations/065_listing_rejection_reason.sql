-- 065_listing_rejection_reason.sql
BEGIN;
ALTER TABLE listings ADD COLUMN IF NOT EXISTS rejection_reason TEXT;
COMMIT;
