-- 063_store_subscription.sql
-- Store subscriptions used the dealer profile before, so store purchases were
-- silently a no-op. Keep store billing on the store profile itself.

BEGIN;

ALTER TABLE store_profiles ADD COLUMN IF NOT EXISTS subscription_plan TEXT NOT NULL DEFAULT 'free';
ALTER TABLE store_profiles ADD COLUMN IF NOT EXISTS subscription_expires_at TIMESTAMPTZ;
ALTER TABLE store_profiles ADD COLUMN IF NOT EXISTS listings_limit INTEGER NOT NULL DEFAULT 10;

COMMIT;
