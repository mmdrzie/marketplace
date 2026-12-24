/* eslint-disable no-restricted-syntax -- news ingestion service uses direct parameterized DB queries */
import { createHash } from 'node:crypto';
import { getDb } from '../../config/database.js';
import {
  NEWS_CATEGORY_SLUGS,
  buildExcerpt,
  buildNewsBody,
  buildNewsSlug,
  calculateNewsReadingTime,
  classifyNewsCategory,
  hasAutomotiveNewsSignal,
  isIrrelevantNewsTitle,
  parseNewsFeed,
} from './news/feedParser.js';

export interface Queryable {
  query(sql: string, params?: unknown[]): Promise<{ rows: unknown[]; rowCount?: number }>;
}

export interface NewsSourceRow {
  id: number;
  slug: string;
  name: string;
  feed_url: string;
  site_url: string | null;
  category_hint: string;
}

export interface NewsIngestError {
  source: string;
  message: string;
}

export interface NewsIngestSummary {
  runId: number | null;
  status: 'ok' | 'partial' | 'error';
  trigger: string;
  startedAt: string;
  finishedAt: string;
  sourcesTotal: number;
  sourcesOk: number;
  sourcesFailed: number;
  itemsFetched: number;
  itemsNew: number;
  itemsDuplicate: number;
  itemsSkipped: number;
  errors: NewsIngestError[];
}

export interface NewsIngestOptions {
  trigger?: string;
  sourceSlug?: string;
  fetchImpl?: typeof fetch;
  db?: Queryable;
  now?: Date;
  maxItemsPerSource?: number;
  maxAgeDays?: number;
  timeoutMs?: number;
}

function positiveInt(raw: string | undefined, fallback: number, min: number, max: number): number {
  const parsed = Number.parseInt(raw ?? '', 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message.slice(0, 500);
  return String(error ?? 'unknown error').slice(0, 500);
}

/** How many days auto-ingested news and ingest run logs are kept. */
function retentionDays(): number {
  return positiveInt(process.env.NEWS_RETENTION_DAYS, 7, 1, 365);
}

async function pruneExpiredNews(db: Queryable, now: Date, days: number): Promise<void> {
  const cutoff = new Date(now.getTime() - days * 24 * 60 * 60 * 1000).toISOString();
  await db.query(
    `DELETE FROM articles
      WHERE auto_ingested = TRUE
        AND COALESCE(published_at, created_at) < $1`,
    [cutoff],
  );
  await db.query('DELETE FROM news_ingest_runs WHERE started_at < $1', [cutoff]);
}

async function loadLookup(db: Queryable): Promise<{ contentTypeId: number; categories: Map<string, number> }> {
  const typeResult = await db.query("SELECT id FROM content_types WHERE slug = 'news' LIMIT 1");
  const typeRow = typeResult.rows[0] as { id?: number | string } | undefined;
  if (!typeRow?.id) throw new Error('content type "news" is not configured (run migrations)');
  const contentTypeId = Number(typeRow.id);

  const categoryResult = await db.query(
    'SELECT id, slug FROM content_categories WHERE slug = ANY($1::text[])',
    [[...NEWS_CATEGORY_SLUGS]],
  );
  const categories = new Map<string, number>();
  for (const row of categoryResult.rows as Array<{ id?: number | string; slug?: string }>) {
    if (row.slug && row.id) categories.set(String(row.slug), Number(row.id));
  }
  return { contentTypeId, categories };
}

async function loadSources(db: Queryable, sourceSlug?: string): Promise<NewsSourceRow[]> {
  const { rows } = await db.query(
    `SELECT id, slug, name, feed_url, site_url, category_hint
       FROM news_sources
      WHERE is_active = TRUE AND ($1::text IS NULL OR slug = $1)
      ORDER BY sort_order ASC, id ASC`,
    [sourceSlug ?? null],
  );
  return (rows as Array<Record<string, unknown>>).map((row) => ({
    id: Number(row.id),
    slug: String(row.slug),
    name: String(row.name),
    feed_url: String(row.feed_url),
    site_url: row.site_url == null ? null : String(row.site_url),
    category_hint: String(row.category_hint ?? 'auto'),
  }));
}

async function fetchFeedText(
  fetchImpl: typeof fetch,
  url: string,
  timeoutMs: number,
): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(url, {
      method: 'GET',
      redirect: 'follow',
      headers: {
        Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.5',
        'User-Agent': 'TeamDecisionNewsBot/1.0 (+https://teamdecision.ir)',
      },
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.text();
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fetches active RSS/Atom sources from the internet, filters relevant
 * automotive/market news, and stores new items as published articles
 * (content type `news`) with source attribution and dedupe keys.
 */
export async function runNewsIngest(options: NewsIngestOptions = {}): Promise<NewsIngestSummary> {
  const trigger = options.trigger ?? 'interval';
  const now = options.now ?? new Date();
  const nowIso = now.toISOString();
  const maxItemsPerSource = options.maxItemsPerSource ?? 30;
  const maxAgeDays = options.maxAgeDays
    ?? positiveInt(process.env.NEWS_MAX_AGE_DAYS, 30, 1, 365);
  const timeoutMs = options.timeoutMs
    ?? positiveInt(process.env.NEWS_FETCH_TIMEOUT_MS, 15000, 2000, 60000);
  const fetchImpl = options.fetchImpl ?? fetch;
  const db = options.db ?? await getDb();

  const startedAt = new Date().toISOString();
  const sources = await loadSources(db, options.sourceSlug);
  const lookup = await loadLookup(db);
  const runResult = await db.query(
    'INSERT INTO news_ingest_runs (trigger, started_at) VALUES ($1, $2) RETURNING id',
    [trigger, nowIso],
  );
  const runIdRaw = (runResult.rows[0] as { id?: number | string } | undefined)?.id;
  const runId = runIdRaw == null ? null : Number(runIdRaw);

  const summary: NewsIngestSummary = {
    runId,
    status: 'ok',
    trigger,
    startedAt,
    finishedAt: startedAt,
    sourcesTotal: sources.length,
    sourcesOk: 0,
    sourcesFailed: 0,
    itemsFetched: 0,
    itemsNew: 0,
    itemsDuplicate: 0,
    itemsSkipped: 0,
    errors: [],
  };

  const maxAgeMs = maxAgeDays * 24 * 60 * 60 * 1000;

  type FeedFetchResult = { ok: true; xml: string } | { ok: false; message: string };
  const fetched = new Map<number, FeedFetchResult>();
  const hostKey = (rawUrl: string): string => {
    try { return new URL(rawUrl).hostname; } catch { return rawUrl; }
  };
  const hostGroups = new Map<string, NewsSourceRow[]>();
  for (const source of sources) {
    const key = hostKey(source.feed_url);
    const group = hostGroups.get(key);
    if (group) group.push(source);
    else hostGroups.set(key, [source]);
  }
  // Fetch feeds concurrently across hosts; requests to the same host stay
  // sequential to avoid rate limits (e.g. multiple Google News feeds).
  await Promise.all([...hostGroups.values()].map(async (group) => {
    for (const source of group) {
      try {
        const xml = await fetchFeedText(fetchImpl, source.feed_url, timeoutMs);
        fetched.set(source.id, { ok: true, xml });
      } catch (error) {
        fetched.set(source.id, { ok: false, message: errorMessage(error) });
      }
    }
  }));

  for (const source of sources) {
    const preloaded = fetched.get(source.id);
    try {
      if (!preloaded?.ok) throw new Error(preloaded?.message ?? 'feed fetch failed');
      const xml = preloaded.xml;
      const feed = parseNewsFeed(xml, source.feed_url);
      const items = feed.items.slice(0, maxItemsPerSource);
      summary.itemsFetched += items.length;

      const validItems: Array<{ item: (typeof items)[number]; title: string; link: string; text: string }> = [];
      for (const item of items) {
        const title = item.title.trim().slice(0, 400);
        const link = item.link.trim();
        if (!title || !/^https?:\/\//i.test(link)) {
          summary.itemsSkipped += 1;
          continue;
        }
        const text = `${title} ${item.summary} ${item.categories.join(' ')}`;
        if (isIrrelevantNewsTitle(title)) {
          summary.itemsSkipped += 1;
          continue;
        }
        if (source.category_hint === 'auto' && !hasAutomotiveNewsSignal(title)) {
          summary.itemsSkipped += 1;
          continue;
        }
        if (item.publishedAt) {
          const publishedMs = new Date(item.publishedAt).getTime();
          if (Number.isFinite(publishedMs) && now.getTime() - publishedMs > maxAgeMs) {
            summary.itemsSkipped += 1;
            continue;
          }
        }
        validItems.push({ item, title, link, text });
      }

      // Inserts are independent (ON CONFLICT DO NOTHING) and run concurrently
      // so a cron invocation fits comfortably inside serverless HTTP timeouts.
      await Promise.all(validItems.map(async ({ item, title, link, text }) => {
        const summaryText = item.summary || item.content || title;
        const excerpt = buildExcerpt(summaryText);
        const effectiveSourceName = item.sourceName || source.name;
        const body = buildNewsBody({
          summary: summaryText,
          sourceName: effectiveSourceName,
          sourceUrl: link,
        });
        const categorySlug = classifyNewsCategory(text, source.category_hint);
        const categoryId = lookup.categories.get(categorySlug) ?? null;
        const externalKey = item.guid || link;
        const externalId = `${source.slug}:${externalKey}`.slice(0, 1000);
        const slug = buildNewsSlug(source.slug, externalKey);
        const contentHash = createHash('sha256')
          .update(`${title}|${summaryText}|${link}`, 'utf8')
          .digest('hex');
        const publishedAt = item.publishedAt ?? nowIso;
        const readingTime = calculateNewsReadingTime(`${title} ${summaryText}`);
        const extraSeo = JSON.stringify({
          sourceName: effectiveSourceName,
          sourceUrl: link,
          sourceSlug: source.slug,
          feedSourceName: source.name,
          feedSourceUrl: source.site_url,
          categorySlug,
          autoIngested: true,
          imageUrl: item.imageUrl,
        });

        const inserted = await db.query(
          `INSERT INTO articles
             (title, slug, excerpt, body, cover_image, content_type_id, category_id,
              author_id, status, is_pinned, reading_time, difficulty, meta_title,
              meta_description, canonical_url, og_image, robots, extra_seo,
              published_at, scheduled_at, created_at, updated_at, source_name,
              source_url, external_id, content_hash, auto_ingested, fetched_at)
           VALUES
             ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13,
              $14, $15, $16, $17, $18::jsonb, $19, $20, $21, $22, $23,
              $24, $25, $26, $27, $28)
           ON CONFLICT DO NOTHING
           RETURNING id`,
          [
            title,
            slug,
            excerpt,
            body,
            null,
            lookup.contentTypeId,
            categoryId,
            null,
            'published',
            false,
            readingTime,
            null,
            title,
            excerpt,
            null,
            null,
            'index,follow',
            extraSeo,
            publishedAt,
            null,
            nowIso,
            nowIso,
            effectiveSourceName,
            link,
            externalId,
            contentHash,
            true,
            nowIso,
          ],
        );

        if (inserted.rows.length > 0) summary.itemsNew += 1;
        else summary.itemsDuplicate += 1;
      }));

      await db.query(
        `UPDATE news_sources
            SET last_fetched_at = $1, last_status = 'ok', last_error = NULL, updated_at = $1
          WHERE id = $2`,
        [nowIso, source.id],
      );
      summary.sourcesOk += 1;
    } catch (error) {
      const message = errorMessage(error);
      summary.sourcesFailed += 1;
      summary.errors.push({ source: source.slug, message });
      await db.query(
        `UPDATE news_sources
            SET last_fetched_at = $1, last_status = 'error', last_error = $2, updated_at = $1
          WHERE id = $3`,
        [nowIso, message, source.id],
      ).catch(() => {});
    }
  }

  try {
    await pruneExpiredNews(db, now, retentionDays());
  } catch (error) {
    console.warn('[news-ingest] cleanup failed:', errorMessage(error));
  }

  summary.status = summary.errors.length === 0
    ? 'ok'
    : summary.sourcesOk > 0 ? 'partial' : 'error';
  const finishedAt = (options.now ?? new Date()).toISOString();
  summary.finishedAt = finishedAt;

  if (runId != null) {
    await db.query(
      `UPDATE news_ingest_runs
          SET status = $1, sources_total = $2, sources_ok = $3, sources_failed = $4,
              items_fetched = $5, items_new = $6, items_duplicate = $7, items_skipped = $8,
              errors = $9::jsonb, finished_at = $10
        WHERE id = $11`,
      [
        summary.status,
        summary.sourcesTotal,
        summary.sourcesOk,
        summary.sourcesFailed,
        summary.itemsFetched,
        summary.itemsNew,
        summary.itemsDuplicate,
        summary.itemsSkipped,
        JSON.stringify(summary.errors),
        finishedAt,
        runId,
      ],
    );
  }

  return summary;
}

let schedulerTimer: ReturnType<typeof setInterval> | null = null;
let schedulerInitialTimer: ReturnType<typeof setTimeout> | null = null;
let schedulerRunning = false;

/**
 * Starts the in-process periodic news ingestion worker (for always-on Node
 * servers). Serverless deployments can call GET /api/v1/cron/news instead.
 * Disable with NEWS_INGEST_ENABLED=false; interval defaults to 10 minutes.
 */
export function startNewsIngestWorker(): () => void {
  if (process.env.NEWS_INGEST_ENABLED === 'false') return () => {};
  const minutes = positiveInt(process.env.NEWS_INGEST_INTERVAL_MINUTES, 10, 1, 180);
  const intervalMs = minutes * 60 * 1000;

  const tick = async () => {
    if (schedulerRunning) return;
    schedulerRunning = true;
    try {
      const summary = await runNewsIngest({ trigger: 'interval' });
      console.log(
        `[news-ingest] status=${summary.status} sources=${summary.sourcesOk}/${summary.sourcesTotal} ` +
        `new=${summary.itemsNew} duplicate=${summary.itemsDuplicate} skipped=${summary.itemsSkipped}`,
      );
    } catch (error) {
      console.warn('[news-ingest] run failed:', error instanceof Error ? error.message : String(error));
    } finally {
      schedulerRunning = false;
    }
  };

  schedulerInitialTimer = setTimeout(tick, Math.min(15000, intervalMs));
  schedulerInitialTimer.unref?.();
  schedulerTimer = setInterval(tick, intervalMs);
  schedulerTimer.unref?.();

  return () => {
    if (schedulerInitialTimer) clearTimeout(schedulerInitialTimer);
    if (schedulerTimer) clearInterval(schedulerTimer);
    schedulerInitialTimer = null;
    schedulerTimer = null;
  };
}
