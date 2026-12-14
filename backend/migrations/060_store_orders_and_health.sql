-- 060_store_orders_and_listing_service_records.sql
-- Minimal store order records and per-listing service history. These replace
-- the localStorage-only "health" page and the static store orders placeholder.

BEGIN;

CREATE TABLE IF NOT EXISTS store_orders (
  id          BIGSERIAL PRIMARY KEY,
  store_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  buyer_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  items       JSONB NOT NULL DEFAULT '[]',
  total       BIGINT NOT NULL DEFAULT 0,
  status      TEXT NOT NULL DEFAULT 'pending'
              CHECK (status IN ('pending', 'confirmed', 'preparing', 'shipped', 'delivered', 'cancelled')),
  notes       TEXT NOT NULL DEFAULT '',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_store_orders_store ON store_orders(store_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_store_orders_buyer ON store_orders(buyer_id, created_at DESC);

CREATE TABLE IF NOT EXISTS listing_service_records (
  id          BIGSERIAL PRIMARY KEY,
  listing_id  BIGINT NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type        TEXT NOT NULL DEFAULT 'maintenance',
  title       TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  service_date DATE NOT NULL DEFAULT CURRENT_DATE,
  mileage     INTEGER,
  cost        BIGINT NOT NULL DEFAULT 0,
  workshop    TEXT NOT NULL DEFAULT '',
  documents   JSONB NOT NULL DEFAULT '[]',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_listing_service_records_listing
  ON listing_service_records(listing_id, service_date DESC);

COMMIT;
