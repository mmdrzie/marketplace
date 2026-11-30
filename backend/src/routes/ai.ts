import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { streamSSE } from 'hono/streaming';
import { validationErrorHook } from '../validation/auth.js';
import { aiAssistantSchema } from '../validation/ai.js';
import { rateLimiter } from '../middleware/rateLimiter.js';
import { AI_LIMITS, anthropicProvider, assistantService } from '../domain/ai/index.js';

const router = new Hono();

/**
 * POST /ai/assistant — SSE stream. Wire format is documented in
 * src/domain/ai/types.ts and api/AI_ASSISTANT.md:
 * one `data: <json>\n\n` line per event, with `type` as the JSON discriminator.
 */
router.post(
  '/assistant',
  rateLimiter('ai'),
  zValidator('json', aiAssistantSchema, validationErrorHook),
  async (c) => {
    const input = c.req.valid('json');
    const requestId = String(c.get('requestId') ?? 'unknown');
    // Logs intentionally contain only the request id and non-PII metadata.
    console.info(`[ai] assistant request requestId=${requestId} model=${anthropicProvider.model}`);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), AI_LIMITS.timeoutMs);

    return streamSSE(c, async (stream) => {
      try {
        for await (const event of assistantService.run(input, controller.signal)) {
          if (event.type === 'error') {
            console.warn(`[ai] assistant error requestId=${requestId} code=${event.code}`);
          }
          await stream.writeSSE({ data: JSON.stringify(event) });
        }
      } catch {
        console.error(`[ai] assistant stream failed requestId=${requestId}`);
        await stream.writeSSE({ data: JSON.stringify({ event: 'error', code: 'ai_unavailable', fallback: '/search?q=' }) });
        await stream.writeSSE({ data: JSON.stringify({ event: 'done' }) });
      } finally {
        clearTimeout(timer);
      }
    });
  },
);

export { router as aiRouter };
