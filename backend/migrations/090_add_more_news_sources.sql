-- 090_add_more_news_sources.sql
-- Add additional verified news feeds relevant to vehicles, machinery, parts,
-- market prices and regulations; each feed was checked to return valid RSS/Atom.

INSERT INTO news_sources (slug, name, feed_url, site_url, category_hint, sort_order, is_active) VALUES
  ('pedal', 'پدال', 'https://www.pedal.ir/feed', 'https://www.pedal.ir', 'car_news', 100, TRUE),
  ('asrekhodro', 'عصر خودرو', 'https://www.asrekhodro.com/rss', 'https://www.asrekhodro.com', 'car_news', 110, TRUE),
  ('eghtesadonline', 'اقتصاد آنلاین', 'https://www.eghtesadonline.com/rss', 'https://www.eghtesadonline.com', 'auto', 120, TRUE),
  ('tejaratnews', 'تجارت‌نیوز', 'https://www.tejaratnews.com/rss', 'https://www.tejaratnews.com', 'auto', 130, TRUE),
  ('khabaronline', 'خبرآنلاین', 'https://www.khabaronline.ir/rss', 'https://www.khabaronline.ir', 'auto', 140, TRUE),
  ('asriran', 'عصر ایران', 'https://www.asriran.com/fa/rss/allnews', 'https://www.asriran.com', 'auto', 150, TRUE),
  ('hamshahri', 'همشهری آنلاین', 'https://www.hamshahrionline.ir/rss', 'https://www.hamshahrionline.ir', 'auto', 160, TRUE),
  ('yjc', 'باشگاه خبرنگاران جوان', 'https://www.yjc.ir/fa/rss/allnews', 'https://www.yjc.ir', 'auto', 170, TRUE),
  ('ilna', 'ایلنا', 'https://www.ilna.ir/rss', 'https://www.ilna.ir', 'auto', 180, TRUE),
  ('imna', 'ایمنا', 'https://www.imna.ir/rss', 'https://www.imna.ir', 'auto', 190, TRUE),
  ('gadgetnews', 'گجت نیوز', 'https://www.gadgetnews.ir/feed', 'https://www.gadgetnews.ir', 'auto', 200, TRUE),
  ('digiato', 'دیجیاتو', 'https://www.digiato.com/feed', 'https://www.digiato.com', 'auto', 210, TRUE),
  ('zoomit', 'زومیت', 'https://www.zoomit.ir/feed/', 'https://www.zoomit.ir', 'auto', 220, TRUE)
ON CONFLICT (slug) DO UPDATE SET
  name = EXCLUDED.name,
  feed_url = EXCLUDED.feed_url,
  site_url = EXCLUDED.site_url,
  category_hint = EXCLUDED.category_hint,
  sort_order = EXCLUDED.sort_order,
  is_active = TRUE,
  updated_at = NOW();

-- The Google News index for khodro45.com returns empty article titles
-- (" - Khodro45") and the site no longer serves its own /feed endpoint.
UPDATE news_sources
SET is_active = FALSE, last_error = NULL, updated_at = NOW()
WHERE slug = 'khodro45';

-- Old auto-ingested rows were fetched before the stricter relevance filter;
-- remove them so the feed is re-populated with platform-relevant items only.
DELETE FROM articles WHERE auto_ingested = TRUE;
