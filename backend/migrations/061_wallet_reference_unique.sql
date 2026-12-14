-- 061_wallet_reference_unique.sql
-- A payment may be credited at most once. The repository already checks
-- hasReference(), but concurrent callbacks need a database-level guarantee.

BEGIN;

CREATE UNIQUE INDEX IF NOT EXISTS wallet_transactions_reference_unique
  ON wallet_transactions (reference_type, reference_id)
  WHERE reference_type IS NOT NULL AND reference_id IS NOT NULL;

COMMIT;
