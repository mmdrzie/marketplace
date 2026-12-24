-- 091_hide_qa_news.sql
-- QA/UI-test articles were published as content type `news` and appeared in
-- the public /news feed. Move them to draft so only real news is shown.

UPDATE articles a
SET status = 'draft', updated_at = NOW()
FROM content_types ct
WHERE a.content_type_id = ct.id
  AND ct.slug = 'news'
  AND a.auto_ingested = FALSE
  AND a.status = 'published'
  AND (a.title LIKE 'مقاله تست%' OR a.slug ILIKE 'qa-%');
