-- 092_news_source_health.sql
-- Track consecutive feed failures and exponential retry backoff for each source.

ALTER TABLE news_sources
  ADD COLUMN IF NOT EXISTS consecutive_failures INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS next_retry_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_news_sources_next_retry
  ON news_sources(next_retry_at)
  WHERE is_active = TRUE;
