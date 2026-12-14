-- 059_payments_columns.sql
-- The payment entity/repository already read/write these columns, but the
-- original 008 migration never created them. Without this migration every
-- payment insert fails with `column "gateway" does not exist`.

BEGIN;

ALTER TABLE payments
  ADD COLUMN IF NOT EXISTS gateway TEXT NOT NULL DEFAULT 'zarinpal',
  ADD COLUMN IF NOT EXISTS reference_id TEXT,
  ADD COLUMN IF NOT EXISTS description TEXT,
  ADD COLUMN IF NOT EXISTS paid_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_payments_provider_id ON payments(provider_id);

COMMIT;
