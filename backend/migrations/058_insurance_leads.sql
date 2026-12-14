-- 058_insurance_leads.sql
-- Store insurance quote requests submitted from /insurance. This is a lead
-- capture flow; it does not bind a policy or take payment.

BEGIN;

CREATE TABLE IF NOT EXISTS insurance_leads (
  id             BIGSERIAL PRIMARY KEY,
  user_id        UUID REFERENCES users(id) ON DELETE SET NULL,
  name           TEXT NOT NULL,
  national_code  TEXT NOT NULL DEFAULT '',
  phone          TEXT NOT NULL,
  category       TEXT NOT NULL DEFAULT '',
  insurer        TEXT NOT NULL DEFAULT '',
  brand          TEXT NOT NULL DEFAULT '',
  model          TEXT NOT NULL DEFAULT '',
  model_year     TEXT NOT NULL DEFAULT '',
  usage          TEXT NOT NULL DEFAULT '',
  details        JSONB NOT NULL DEFAULT '{}',
  status         TEXT NOT NULL DEFAULT 'new',
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_insurance_leads_created ON insurance_leads(created_at DESC);

COMMIT;
