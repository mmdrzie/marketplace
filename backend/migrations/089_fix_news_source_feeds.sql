-- 089_fix_news_source_feeds.sql
-- Replace dead/blocked RSS endpoints seeded in 087 with verified working feeds.

UPDATE news_sources SET feed_url = 'https://www.isna.ir/rss' WHERE slug = 'isna';
UPDATE news_sources SET feed_url = 'https://www.mehrnews.com/rss' WHERE slug = 'mehr';
UPDATE news_sources SET feed_url = 'https://www.irna.ir/rss' WHERE slug = 'irna';

-- farsnews.ir has a TLS certificate mismatch on www and no RSS XML on /rss/*;
-- use a Google News query restricted to the domain instead.
UPDATE news_sources
SET feed_url = 'https://news.google.com/rss/search?q=site:farsnews.ir+%D8%AE%D9%88%D8%AF%D8%B1%D9%88&hl=fa&gl=IR&ceid=IR:fa'
WHERE slug = 'fars';

-- khodro45.com removed its WordPress feed (/feed returns 404); use a
-- domain-restricted Google News query instead.
UPDATE news_sources
SET feed_url = 'https://news.google.com/rss/search?q=site:khodro45.com&hl=fa&gl=IR&ceid=IR:fa'
WHERE slug = 'khodro45';

-- tasnimnews.com does not resolve from the ingestion network and has no
-- Google News index; replace the seed row with Tabnak's working RSS feed.
UPDATE news_sources
SET slug = 'tabnak',
    name = 'خبرگزاری تابناک',
    feed_url = 'https://www.tabnak.ir/fa/rss',
    site_url = 'https://www.tabnak.ir',
    last_status = NULL,
    last_error = NULL,
    last_fetched_at = NULL
WHERE slug = 'tasnim';

UPDATE news_sources
SET last_status = NULL, last_error = NULL, last_fetched_at = NULL
WHERE slug IN ('isna', 'mehr', 'irna', 'fars', 'khodro45');
