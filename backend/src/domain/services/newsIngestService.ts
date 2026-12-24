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
  normalizeNewsText,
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
  consecutive_failures: number;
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
  skippedReason?: 'locked';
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

const DAY_MS = 24 * 60 * 60 * 1000;
const NEWS_INGEST_LOCK_ID = 918_273_645;

function errorMessage(error: unknown): string {
  if (error instanceof Error) {
    const cause = (error as Error & { cause?: unknown }).cause;
    let causeText = '';
    if (cause instanceof Error) {
      const code = (cause as Error & { code?: unknown }).code;
      causeText = `${code ? `${String(code)}: ` : ''}${cause.message}`;
    } else if (cause != null) {
      causeText = String(cause);
    }
    const base = error.name && error.name !== 'Error' ? `${error.name}: ${error.message}` : error.message;
    return (causeText ? `${base} (${causeText})` : base).slice(0, 500);
  }
  return String(error ?? 'unknown error').slice(0, 500);
}

/** How many days auto-ingested news stay published before being archived. */
function retentionDays(): number {
  return positiveInt(process.env.NEWS_RETENTION_DAYS, 7, 1, 365);
}

/** How many days archived auto news is kept before permanent deletion. */
function purgeDays(): number {
  return Math.max(retentionDays(), positiveInt(process.env.NEWS_PURGE_DAYS, 30, 1, 365));
}

async function pruneExpiredNews(
  db: Queryable,
  now: Date,
  retainDays: number,
  purgeAfterDays: number,
): Promise<void> {
  const retainCutoff = new Date(now.getTime() - retainDays * DAY_MS).toISOString();
  const purgeCutoff = new Date(now.getTime() - purgeAfterDays * DAY_MS).toISOString();
  await db.query(
    `UPDATE articles
        SET status = 'archived', robots = 'noindex,nofollow', updated_at = $2
      WHERE auto_ingested = TRUE
        AND status = 'published'
        AND COALESCE(published_at, created_at) < $1`,
    [retainCutoff, now.toISOString()],
  );
  await db.query(
    `DELETE FROM articles
      WHERE auto_ingested = TRUE
        AND status = 'archived'
        AND COALESCE(published_at, created_at) < $1`,
    [purgeCutoff],
  );
  await db.query('DELETE FROM news_ingest_runs WHERE started_at < $1', [retainCutoff]);
}

interface PgLockClient {
  query: Queryable['query'];
  release: () => void;
}

/** Session-level advisory lock so cron and local workers never overlap. */
async function tryAcquireNewsLock(
  db: Queryable,
): Promise<{ acquired: boolean; release: () => Promise<void> }> {
  const pool = db as Queryable & { connect?: () => Promise<PgLockClient> };
  if (typeof pool.connect !== 'function') return { acquired: true, release: async () => {} };
  const client = await pool.connect();
  try {
    const result = await client.query('SELECT pg_try_advisory_lock($1) AS locked', [NEWS_INGEST_LOCK_ID]);
    const locked = Boolean((result.rows[0] as { locked?: boolean } | undefined)?.locked);
    if (!locked) {
      client.release();
      return { acquired: false, release: async () => {} };
    }
    return {
      acquired: true,
      release: async () => {
        try {
          await client.query('SELECT pg_advisory_unlock($1)', [NEWS_INGEST_LOCK_ID]);
        } finally {
          client.release();
        }
      },
    };
  } catch (error) {
    client.release();
    throw error;
  }
}

function normalizeImageUrl(raw: string | null | undefined): string | null {
  const value = String(raw ?? '').trim();
  if (!value) return null;
  const normalized = value.startsWith('//') ? `https:${value}` : value.replace(/^http:\/\//i, 'https://');
  if (!/^https:\/\//i.test(normalized) || normalized.length > 2000) return null;
  return normalized;
}

const TITLE_STOPWORDS = new Set([
  'و', 'در', 'به', 'از', 'با', 'که', 'این', 'آن', 'برای', 'روی', 'تا', 'را', 'است',
  'شد', 'شده', 'های', 'ها', 'یک', 'هم', 'نیز', 'اما', 'یا', 'بر', 'پس', 'چه',
]);

function titleTokens(title: string): string[] {
  return normalizeNewsText(title)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((token) => token.length >= 3 && !TITLE_STOPWORDS.has(token));
}

function isNearDuplicateTitle(tokens: string[], existing: string[][]): boolean {
  if (tokens.length === 0) return false;
  const setA = new Set(tokens);
  for (const other of existing) {
    if (other.length === 0) continue;
    const setB = new Set(other);
    let intersection = 0;
    for (const token of setA) if (setB.has(token)) intersection += 1;
    const union = setA.size + setB.size - intersection;
    if (union > 0 && intersection / union >= 0.8) return true;
  }
  return false;
}

async function fetchFeedWithRetry(
  fetchImpl: typeof fetch,
  url: string,
  timeoutMs: number,
  retryDelayMs: number,
): Promise<string> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      return await fetchFeedText(fetchImpl, url, timeoutMs);
    } catch (error) {
      lastError = error;
      if (attempt >= 2) break;
      const msg = errorMessage(error);
      // Permanent 4xx responses are not worth retrying (429 is rate limiting).
      if (/^HTTP 4(?!29)\d\d/.test(msg)) break;
      if (retryDelayMs > 0) await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
    }
  }
  throw lastError;
}

async function notifyNewsAlert(summary: NewsIngestSummary): Promise<void> {
  const url = (process.env.NEWS_ALERT_WEBHOOK_URL || '').trim();
  if (!url || !/^https?:\/\//i.test(url) || summary.status === 'ok') return;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const text = `[news-ingest] status=${summary.status} failed=${summary.sourcesFailed}/${summary.sourcesTotal} ` +
      `new=${summary.itemsNew} errors=${summary.errors.slice(0, 4).map((e) => `${e.source}: ${e.message}`).join(' | ')}`;
    await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, summary }),
      signal: controller.signal,
    });
  } catch (error) {
    console.warn('[news-ingest] alert webhook failed:', errorMessage(error));
  } finally {
    clearTimeout(timer);
  }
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
    `SELECT id, slug, name, feed_url, site_url, category_hint, consecutive_failures
       FROM news_sources
      WHERE is_active = TRUE
        AND ($1::text IS NULL OR slug = $1)
        AND ($1::text IS NOT NULL OR next_retry_at IS NULL OR next_retry_at <= NOW())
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
    consecutive_failures: Number(row.consecutive_failures ?? 0),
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
  const db = options.db ?? await getDb();
  const lock = await tryAcquireNewsLock(db);
  if (!lock.acquired) {
    const trigger = options.trigger ?? 'interval';
    const now = options.now ?? new Date();
    const iso = now.toISOString();
    console.warn('[news-ingest] skipped: another ingestion run is active');
    return {
      runId: null,
      status: 'ok',
      trigger,
      startedAt: iso,
      finishedAt: iso,
      sourcesTotal: 0,
      sourcesOk: 0,
      sourcesFailed: 0,
      itemsFetched: 0,
      itemsNew: 0,
      itemsDuplicate: 0,
      itemsSkipped: 0,
      errors: [],
      skippedReason: 'locked',
    };
  }
  try {
    return await runNewsIngestLocked(options, db);
  } finally {
    await lock.release().catch((error) => {
      console.warn('[news-ingest] lock release failed:', errorMessage(error));
    });
  }
}

async function runNewsIngestLocked(
  options: NewsIngestOptions,
  db: Queryable,
): Promise<NewsIngestSummary> {
  const trigger = options.trigger ?? 'interval';
  const now = options.now ?? new Date();
  const nowIso = now.toISOString();
  const maxItemsPerSource = options.maxItemsPerSource ?? 30;
  const maxAgeDays = options.maxAgeDays
    ?? positiveInt(process.env.NEWS_MAX_AGE_DAYS, 30, 1, 365);
  const timeoutMs = options.timeoutMs
    ?? positiveInt(process.env.NEWS_FETCH_TIMEOUT_MS, 15000, 2000, 60000);
  const retryDelayMs = options.fetchImpl
    ? 0
    : positiveInt(process.env.NEWS_FETCH_RETRY_DELAY_MS, 750, 0, 5000);
  const fetchImpl = options.fetchImpl ?? fetch;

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

  const maxAgeMs = Math.min(maxAgeDays, retentionDays()) * DAY_MS;

  let recentTitleSets: string[][] = [];
  try {
    const recent = await db.query(
      `SELECT title FROM articles
        WHERE auto_ingested = TRUE
          AND COALESCE(published_at, created_at) >= $1`,
      [new Date(now.getTime() - Math.max(retentionDays(), 2) * DAY_MS).toISOString()],
    );
    recentTitleSets = (recent.rows as Array<{ title?: string }>)
      .map((row) => titleTokens(String(row.title ?? '')))
      .filter((tokens) => tokens.length > 0);
  } catch (error) {
    console.warn('[news-ingest] dedupe index load failed:', errorMessage(error));
  }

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
  // Fetch feeds concurrently (bounded); requests to the same host stay
  // sequential to avoid rate limits (e.g. multiple Google News feeds).
  const groupList = [...hostGroups.values()];
  const concurrency = Math.min(6, groupList.length);
  let nextGroup = 0;
  await Promise.all(Array.from({ length: concurrency }, async () => {
    while (nextGroup < groupList.length) {
      const group = groupList[nextGroup];
      nextGroup += 1;
      for (const source of group) {
        try {
          const xml = await fetchFeedWithRetry(fetchImpl, source.feed_url, timeoutMs, retryDelayMs);
          fetched.set(source.id, { ok: true, xml });
        } catch (error) {
          fetched.set(source.id, { ok: false, message: errorMessage(error) });
        }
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
        const tokens = titleTokens(title);
        if (isNearDuplicateTitle(tokens, recentTitleSets)) {
          summary.itemsDuplicate += 1;
          continue;
        }
        recentTitleSets.push(tokens);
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
        const categorySlug = classifyNewsCategory(text, source.category_hint, title);
        const categoryId = lookup.categories.get(categorySlug) ?? null;
        const coverImage = normalizeImageUrl(item.imageUrl);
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
          imageUrl: coverImage,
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
            coverImage,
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
            coverImage,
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
            SET last_fetched_at = $1, last_status = 'ok', last_error = NULL,
                consecutive_failures = 0, next_retry_at = NULL, updated_at = $1
          WHERE id = $2`,
        [nowIso, source.id],
      );
      summary.sourcesOk += 1;
    } catch (error) {
      const message = errorMessage(error);
      summary.sourcesFailed += 1;
      summary.errors.push({ source: source.slug, message });
      const failures = (source.consecutive_failures ?? 0) + 1;
      const backoffMinutes = Math.min(360, 5 * 2 ** Math.min(failures, 6));
      const nextRetryAt = new Date(now.getTime() + backoffMinutes * 60_000).toISOString();
      await db.query(
        `UPDATE news_sources
            SET last_fetched_at = $1, last_status = 'error', last_error = $2, updated_at = $1,
                consecutive_failures = $4, next_retry_at = $5
          WHERE id = $3`,
        [nowIso, message, source.id, failures, nextRetryAt],
      ).catch(() => {});
    }
  }

  try {
    await pruneExpiredNews(db, now, retentionDays(), purgeDays());
  } catch (error) {
    console.warn('[news-ingest] cleanup failed:', errorMessage(error));
  }

  summary.status = summary.errors.length === 0
    ? 'ok'
    : summary.sourcesOk > 0 ? 'partial' : 'error';
  if (summary.status !== 'ok') {
    console.warn(
      `[news-ingest] ${summary.status}: ` +
      summary.errors.slice(0, 8).map((e) => `${e.source}: ${e.message}`).join(' | '),
    );
    await notifyNewsAlert(summary);
  }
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
