import { Hono } from 'hono';
import { createHash, timingSafeEqual } from 'node:crypto';
import { OutboxWorker } from '../domain/infrastructure/outbox/OutboxWorker.js';
import { runNewsIngest } from '../domain/services/newsIngestService.js';

const router = new Hono();

/** Hash both values first so the comparison is constant-time and length-safe. */
function secretsEqual(a: string, b: string): boolean {
  const digestA = createHash('sha256').update(a, 'utf8').digest();
  const digestB = createHash('sha256').update(b, 'utf8').digest();
  return timingSafeEqual(digestA, digestB);
}

function authorizeCron(c: { req: { header: (name: string) => string | undefined } }): Response | null {
  const secret = process.env.CRON_SECRET || '';
  if (!secret) {
    return new Response(JSON.stringify({ success: false, error: { code: 'SERVICE_UNAVAILABLE', message: 'CRON_SECRET is not configured' } }), {
      status: 503,
      headers: { 'Content-Type': 'application/json' },
    });
  }
  const provided = c.req.header('authorization')?.replace(/^Bearer\s+/i, '')
    || c.req.header('x-cron-secret')
    || '';
  if (!secretsEqual(provided, secret)) {
    return new Response(JSON.stringify({ success: false, error: { code: 'FORBIDDEN', message: 'Forbidden' } }), {
      status: 403,
      headers: { 'Content-Type': 'application/json' },
    });
  }
  return null;
}

/**
 * Serverless-safe outbox tick. Point an external cron at:
 *   GET /api/v1/cron/outbox
 *   Authorization: Bearer <CRON_SECRET>
 *
 * Vercel's function entry does not start the long-running worker, so this
 * endpoint (or a Node always-on API) is required for projections, summaries,
 * notifications and push delivery.
 */
router.get('/outbox', async (c) => {
  const denied = authorizeCron(c);
  if (denied) return denied;

  const worker = new OutboxWorker();
  await worker.runOnce();
  return c.json({ success: true, data: { processed: true, at: new Date().toISOString() } });
});

/**
 * Periodic news ingest tick for serverless / external schedulers:
 *   GET /api/v1/cron/news?source=<optional slug>
 *   Authorization: Bearer <CRON_SECRET>
 */
router.get('/news', async (c) => {
  const denied = authorizeCron(c);
  if (denied) return denied;

  try {
    const source = (c.req.query('source') ?? '').trim() || undefined;
    const result = await runNewsIngest({ trigger: 'cron', sourceSlug: source });
    if (result.status === 'error') {
      return c.json({ success: false, data: result, error: { code: 'NEWS_INGEST_FAILED', message: 'All news sources failed' } }, 503);
    }
    return c.json({ success: true, data: result });
  } catch (error) {
    console.error('[cron] news ingest failed:', error instanceof Error ? error.message : error);
    return c.json(
      { success: false, error: { code: 'NEWS_INGEST_FAILED', message: 'News ingestion failed' } },
      500,
    );
  }
});

export { router as cronRouter };
