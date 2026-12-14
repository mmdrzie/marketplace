-- 066_subscription_plan_values.sql
-- The payment/UI plans are basic/professional/enterprise, but the old check
-- only allowed basic/premium. Subscription completion failed after the payment
-- was already marked completed.

BEGIN;

ALTER TABLE dealer_profiles DROP CONSTRAINT IF EXISTS dealer_profiles_subscription_plan_check;
ALTER TABLE dealer_profiles ADD CONSTRAINT dealer_profiles_subscription_plan_check
  CHECK (subscription_plan IN ('free', 'basic', 'professional', 'enterprise', 'premium'));

COMMIT;
