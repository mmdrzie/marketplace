-- 064_tender_fields.sql
-- The tender form collected type/quantity/duration/min-max budget but the API
-- discarded them and fabricated quantity=1, duration=''. Persist them.

BEGIN;

ALTER TABLE tenders ADD COLUMN IF NOT EXISTS type TEXT NOT NULL DEFAULT 'contract';
ALTER TABLE tenders ADD COLUMN IF NOT EXISTS quantity INTEGER NOT NULL DEFAULT 1;
ALTER TABLE tenders ADD COLUMN IF NOT EXISTS duration TEXT NOT NULL DEFAULT '';
ALTER TABLE tenders ADD COLUMN IF NOT EXISTS budget_min BIGINT NOT NULL DEFAULT 0;
ALTER TABLE tenders ADD COLUMN IF NOT EXISTS budget_max BIGINT NOT NULL DEFAULT 0;

UPDATE tenders SET budget_min = budget, budget_max = budget
 WHERE budget_min = 0 AND budget_max = 0 AND budget > 0;

COMMIT;
