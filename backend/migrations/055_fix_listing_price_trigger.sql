-- 055_fix_listing_price_trigger.sql
-- The original price trigger ran BEFORE INSERT and tried to insert a child
-- price event while the parent listing did not exist yet, violating the FK.
-- Split sold-field assignment (BEFORE) from price-event logging (AFTER).

BEGIN;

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

COMMIT;
