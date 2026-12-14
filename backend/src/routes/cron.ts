import { Hono } from 'hono';
import { OutboxWorker } from '../domain/infrastructure/outbox/OutboxWorker.js';

const router = new Hono();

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
  const secret = process.env.CRON_SECRET || '';
  if (!secret) {
    return c.json({ success: false, error: { message: 'CRON_SECRET is not configured' } }, 503);
  }
  const provided = c.req.header('authorization')?.replace(/^Bearer\s+/i, '')
    || c.req.header('x-cron-secret')
    || '';
  if (provided !== secret) {
    return c.json({ success: false, error: { message: 'Forbidden' } }, 403);
  }

  const worker = new OutboxWorker();
  await worker.runOnce();
  return c.json({ success: true, data: { processed: true, at: new Date().toISOString() } });
});

export { router as cronRouter };
