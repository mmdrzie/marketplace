-- 054_decision_data.sql
-- Decision Center data layer: price history, sold prices, versioned import rates,
-- TCO assumptions, model metrics and a monthly market aggregate.

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Listing price history
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS listing_price_events (
  id BIGSERIAL PRIMARY KEY,
  listing_id BIGINT NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  price BIGINT NOT NULL,
  price_type price_type,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  source TEXT NOT NULL DEFAULT 'application'
);

CREATE INDEX IF NOT EXISTS idx_listing_price_events_listing
  ON listing_price_events(listing_id, recorded_at ASC);
CREATE INDEX IF NOT EXISTS idx_listing_price_events_recorded
  ON listing_price_events(recorded_at DESC);

ALTER TABLE listings
  ADD COLUMN IF NOT EXISTS sold_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS sold_price BIGINT;

CREATE INDEX IF NOT EXISTS idx_listings_sold_at
  ON listings(sold_at DESC) WHERE status = 'sold';

-- Backfill the current asking price for existing listings, once.
INSERT INTO listing_price_events (listing_id, price, price_type, recorded_at, source)
SELECT l.id, l.price, l.price_type, COALESCE(l.published_at, l.created_at), 'backfill'
FROM listings l
WHERE l.price > 0
  AND NOT EXISTS (
    SELECT 1 FROM listing_price_events e WHERE e.listing_id = l.id
  );

-- Preserve a historical archive for already-sold rows. Demo rows have their
-- real publication date; production rows fall back to updated_at.
UPDATE listings
SET sold_at = COALESCE(sold_at, COALESCE(published_at, created_at) + INTERVAL '20 days'),
    sold_price = COALESCE(sold_price, price)
WHERE status = 'sold'
  AND sold_at IS NULL;

CREATE OR REPLACE FUNCTION set_listing_sold_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.status = 'sold' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'sold') THEN
    NEW.sold_at := COALESCE(NEW.sold_at, NOW());
    NEW.sold_price := COALESCE(NEW.sold_price, NEW.price);
  END IF;
  RETURN NEW;
END;
$$;

-- AFTER INSERT: the parent row must exist before the child price event can
-- reference it. A BEFORE trigger here would violate the FK on every insert.
CREATE OR REPLACE FUNCTION log_listing_price_event()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'INSERT' OR NEW.price IS DISTINCT FROM OLD.price THEN
    INSERT INTO listing_price_events (listing_id, price, price_type, source)
    VALUES (NEW.id, NEW.price, NEW.price_type, 'trigger');
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_listing_sold_fields ON listings;
CREATE TRIGGER trg_listing_sold_fields
BEFORE INSERT OR UPDATE OF status ON listings
FOR EACH ROW EXECUTE FUNCTION set_listing_sold_fields();

DROP TRIGGER IF EXISTS trg_listing_price_event ON listings;
CREATE TRIGGER trg_listing_price_event
AFTER INSERT OR UPDATE OF price ON listings
FOR EACH ROW EXECUTE FUNCTION log_listing_price_event();

-- ---------------------------------------------------------------------------
-- 2. Versioned import rate cards
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS import_rate_cards (
  id BIGSERIAL PRIMARY KEY,
  version TEXT NOT NULL UNIQUE,
  effective_from DATE NOT NULL,
  effective_to DATE,
  duty_base NUMERIC(6,4) NOT NULL DEFAULT 0.40,
  duty_over_2500_add NUMERIC(6,4) NOT NULL DEFAULT 0.10,
  duty_over_3000_add NUMERIC(6,4) NOT NULL DEFAULT 0.15,
  duty_diesel_add NUMERIC(6,4) NOT NULL DEFAULT 0.05,
  duty_hybrid_sub NUMERIC(6,4) NOT NULL DEFAULT 0.05,
  duty_electric NUMERIC(6,4) NOT NULL DEFAULT 0.04,
  used_multiplier NUMERIC(5,3) NOT NULL DEFAULT 0.85,
  vat_rate NUMERIC(6,4) NOT NULL DEFAULT 0.10,
  clearance_toman BIGINT NOT NULL DEFAULT 80000000,
  transport_toman BIGINT NOT NULL DEFAULT 50000000,
  commercial_profit_rate NUMERIC(6,4) NOT NULL DEFAULT 0.20,
  freezone_multiplier NUMERIC(5,3) NOT NULL DEFAULT 0.70,
  north_multiplier NUMERIC(5,3) NOT NULL DEFAULT 1.15,
  source_url TEXT,
  notes TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_import_rate_cards_active
  ON import_rate_cards(effective_from DESC) WHERE is_active = true;

INSERT INTO import_rate_cards
  (version, effective_from, duty_base, duty_over_2500_add, duty_over_3000_add,
   duty_diesel_add, duty_hybrid_sub, duty_electric, used_multiplier, vat_rate,
   clearance_toman, transport_toman, commercial_profit_rate,
   freezone_multiplier, north_multiplier, notes)
VALUES
  ('1405-09-v1', DATE '2026-11-01', 0.40, 0.10, 0.15, 0.05, 0.05, 0.04, 0.85, 0.10,
   80000000, 50000000, 0.20, 0.70, 1.15,
   'نرخ‌نامه برآوردی داخلی؛ جایگزین نرخ‌نامه رسمی نیست.')
ON CONFLICT (version) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 3. TCO assumptions (versioned JSON)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS market_assumptions (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL,
  version TEXT NOT NULL,
  effective_from DATE NOT NULL,
  source TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO market_assumptions (key, value, version, effective_from, source)
VALUES (
  'tco',
  '{"years":5,"annualKm":20000,"fuelPer100Km":8,"fuelPriceToman":6000,"insuranceRate":0.02,"maintenanceRate":0.008,"taxRate":0.001,"residualCurve":[0.88,0.80,0.73,0.67,0.62]}'::jsonb,
  '1405-09-v1',
  DATE '2026-11-01',
  'فرض‌های داخلی؛ قابل بازبینی'
)
ON CONFLICT (key) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 4. Model-level metrics for explainable matching (filled by admins later)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS vehicle_model_metrics (
  model_id BIGINT PRIMARY KEY REFERENCES vehicle_models(id) ON DELETE CASCADE,
  fuel_l_100km NUMERIC(5,2),
  reliability_score SMALLINT CHECK (reliability_score BETWEEN 0 AND 100),
  parts_index SMALLINT CHECK (parts_index BETWEEN 0 AND 100),
  resale_index SMALLINT CHECK (resale_index BETWEEN 0 AND 100),
  safety_score SMALLINT CHECK (safety_score BETWEEN 0 AND 100),
  source TEXT,
  effective_from DATE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ---------------------------------------------------------------------------
-- 5. Monthly market aggregate (cohort of published/sold listings)
-- ---------------------------------------------------------------------------
DROP MATERIALIZED VIEW IF EXISTS market_monthly;

CREATE MATERIALIZED VIEW market_monthly AS
SELECT
  date_trunc('month', COALESCE(l.published_at, l.created_at)) AS month,
  l.category_id,
  c.parent_id AS root_category_id,
  l.province_id,
  COUNT(*)::int AS count,
  AVG(NULLIF(l.price, 0))::bigint AS avg_price,
  percentile_cont(0.5) WITHIN GROUP (ORDER BY l.price)::bigint AS median_price
FROM listings l
JOIN categories c ON c.id = l.category_id
WHERE l.deleted_at IS NULL
  AND l.price > 0
  AND l.status IN ('published', 'sold')
GROUP BY 1, 2, 3, 4;

CREATE UNIQUE INDEX idx_market_monthly_unique
  ON market_monthly(month, category_id, COALESCE(province_id, 0));
CREATE INDEX idx_market_monthly_root
  ON market_monthly(root_category_id, month);

COMMIT;
