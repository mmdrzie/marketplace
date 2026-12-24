-- 087_news_ingestion.sql
-- Automatic live news ingestion from Iranian news agencies (RSS/Atom).
-- News items are stored in the existing content domain (`articles`) with
-- provenance metadata and unique dedupe keys; the public /news section reads
-- them through /api/v1/v2/contents?type=news without a feature flag.

ALTER TABLE articles
  ADD COLUMN IF NOT EXISTS source_name    TEXT,
  ADD COLUMN IF NOT EXISTS source_url     TEXT,
  ADD COLUMN IF NOT EXISTS external_id    TEXT,
  ADD COLUMN IF NOT EXISTS content_hash   TEXT,
  ADD COLUMN IF NOT EXISTS auto_ingested  BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS fetched_at     TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS image_credit   TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_articles_external_id
  ON articles(external_id) WHERE external_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_articles_auto_source_url
  ON articles(source_url) WHERE auto_ingested = TRUE AND source_url IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_articles_auto_ingested
  ON articles(auto_ingested, published_at DESC) WHERE auto_ingested = TRUE;

CREATE TABLE IF NOT EXISTS news_sources (
  id            BIGSERIAL PRIMARY KEY,
  slug          TEXT NOT NULL UNIQUE CHECK (slug = LOWER(slug)),
  name          TEXT NOT NULL,
  feed_url      TEXT NOT NULL,
  site_url      TEXT,
  category_hint TEXT NOT NULL DEFAULT 'auto',
  language      TEXT NOT NULL DEFAULT 'fa',
  is_active     BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order    INT NOT NULL DEFAULT 0,
  last_fetched_at TIMESTAMPTZ,
  last_status   TEXT,
  last_error    TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS news_ingest_runs (
  id              BIGSERIAL PRIMARY KEY,
  trigger         TEXT NOT NULL DEFAULT 'interval',
  status          TEXT NOT NULL DEFAULT 'running',
  sources_total   INT NOT NULL DEFAULT 0,
  sources_ok      INT NOT NULL DEFAULT 0,
  sources_failed  INT NOT NULL DEFAULT 0,
  items_fetched   INT NOT NULL DEFAULT 0,
  items_new       INT NOT NULL DEFAULT 0,
  items_duplicate INT NOT NULL DEFAULT 0,
  items_skipped   INT NOT NULL DEFAULT 0,
  errors          JSONB NOT NULL DEFAULT '[]'::jsonb,
  started_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  finished_at     TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_news_ingest_runs_started
  ON news_ingest_runs(started_at DESC);

-- Ensure news categories exist for fresh databases (existing seed rows kept).
INSERT INTO content_categories (slug, title, description, path, sort_order) VALUES
  ('car_news', 'اخبار خودرو', 'تازه‌ترین اخبار بازار خودروی سواری ایران و جهان', 'news/car', 1),
  ('motorcycle_news', 'اخبار موتورسیکلت', 'اخبار موتورسیکلت و بازار دوچرخ', 'news/moto', 2),
  ('truck_news', 'اخبار کامیون و حمل‌ونقل', 'اخبار کامیون، اتوبوس و ناوگان تجاری', 'news/truck', 3),
  ('industrial_news', 'اخبار ماشین‌آلات صنعتی', 'اخبار ماشین‌آلات راهسازی و تجهیزات صنعتی', 'news/industrial', 4),
  ('agri_news', 'اخبار ماشین‌آلات کشاورزی', 'اخبار تراکتور و ماشین‌آلات کشاورزی', 'news/agri', 5),
  ('market_prices', 'بازار و قیمت‌ها', 'قیمت خودرو، بازار و معاملات', 'news/market', 6),
  ('regulations', 'مقررات و واردات', 'مقررات، گمرک و واردات خودرو', 'news/law', 7)
ON CONFLICT (slug) DO NOTHING;

-- Seed a multi-agency set of Iranian news sources. Feed URLs can be edited in
-- the admin/DB without changing code; failing feeds are isolated per source.
INSERT INTO news_sources (slug, name, feed_url, site_url, category_hint, sort_order) VALUES
  ('isna', 'خبرگزاری ایسنا', 'https://www.isna.ir/rss/economy', 'https://www.isna.ir', 'auto', 10),
  ('mehr', 'خبرگزاری مهر', 'https://www.mehrnews.com/rss/economy', 'https://www.mehrnews.com', 'auto', 20),
  ('irna', 'خبرگزاری ایرنا', 'https://www.irna.ir/rss/economy', 'https://www.irna.ir', 'auto', 30),
  ('tasnim', 'خبرگزاری تسنیم', 'https://www.tasnimnews.com/fa/rss/feed/0/8/0', 'https://www.tasnimnews.com', 'auto', 40),
  ('fars', 'خبرگزاری فارس', 'https://www.farsnews.ir/rss/economy', 'https://www.farsnews.ir', 'auto', 50),
  ('khodro45', 'خودرو ۴۵', 'https://khodro45.com/feed/', 'https://khodro45.com', 'car_news', 60),
  ('donya_egh', 'دنیای اقتصاد', 'https://donya-e-eqtesad.com/rss', 'https://donya-e-eqtesad.com', 'auto', 70),
  -- Google News RSS query feeds aggregate multiple Iranian agencies; the
  -- parser attributes each item to its <source> agency when available.
  ('google_car', 'گوگل نیوز — خودرو ایران', 'https://news.google.com/rss/search?q=%D8%AE%D9%88%D8%AF%D8%B1%D9%88+%D8%A7%DB%8C%D8%B1%D8%A7%D9%86&hl=fa&gl=IR&ceid=IR:fa', 'https://news.google.com', 'auto', 80),
  ('google_market', 'گوگل نیوز — بازار خودرو', 'https://news.google.com/rss/search?q=%D9%82%DB%8C%D9%85%D8%AA+%D8%AE%D9%88%D8%AF%D8%B1%D9%88+%D8%A8%D8%A7%D8%B2%D8%A7%D8%B1&hl=fa&gl=IR&ceid=IR:fa', 'https://news.google.com', 'auto', 90)
ON CONFLICT (slug) DO NOTHING;
