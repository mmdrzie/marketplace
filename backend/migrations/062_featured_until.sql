-- 062_featured_until.sql
-- Featured listings need a tier and an expiry; is_featured alone was permanent
-- and never affected result ordering.

BEGIN;

ALTER TABLE listings ADD COLUMN IF NOT EXISTS featured_tier TEXT;
ALTER TABLE listings ADD COLUMN IF NOT EXISTS featured_until TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_listings_featured_active
  ON listings (is_featured, featured_until)
  WHERE status = 'published';

COMMIT;
