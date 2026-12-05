import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { streamSSE } from 'hono/streaming';
import { validationErrorHook } from '../validation/auth.js';
import { aiAssistantSchema } from '../validation/ai.js';
import { rateLimiter } from '../middleware/rateLimiter.js';
import {
  AssistantService,
  aiTimeoutMs,
  describeAiProvider,
  getAiProvider,
  toAiErrorCode,
} from '../domain/ai/index.js';

const router = new Hono();

/**
 * POST /ai/assistant — SSE stream. Wire format is documented in
 * src/domain/ai/types.ts and docs/AI_ASSISTANT.md:
 * one `data: <json>\n\n` line per event, with `type` as the JSON discriminator.
 *
 * The provider instance is selected once at startup (`getAiProvider`) and
 * shared by every request. An invalid configuration exits the process at boot
 * instead of failing on the first user message.
 */
router.post(
  '/assistant',
  rateLimiter('ai'),
  zValidator('json', aiAssistantSchema, validationErrorHook),
  async (c) => {
    const input = c.req.valid('json');
    const requestId = String(c.get('requestId') ?? 'unknown');
    const providerInfo = describeAiProvider();
    // Logs intentionally contain only the request id and non-PII metadata.
    // Never log the API key, headers or upstream bodies.
    console.info(
      `[ai] assistant request requestId=${requestId} provider=${providerInfo.provider} model=${providerInfo.model || 'local'}`,
    );

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), aiTimeoutMs());
    // Propagate a client disconnect (frontend `stop()`, tab close) to the
    // upstream provider request instead of letting it run until the timeout.
    const onClientAbort = () => controller.abort();
    if (c.req.raw.signal.aborted) controller.abort();
    else c.req.raw.signal.addEventListener('abort', onClientAbort, { once: true });

    return streamSSE(c, async (stream) => {
      try {
        const provider = getAiProvider();
        const service = new AssistantService(provider);
        for await (const event of service.run(input, controller.signal)) {
          if (event.type === 'error') {
            console.warn(`[ai] assistant error requestId=${requestId} code=${event.code}`);
          }
          await stream.writeSSE({ data: JSON.stringify(event) });
        }
      } catch (error) {
        const code = toAiErrorCode(error, controller.signal.aborted);
        console.error(`[ai] assistant stream failed requestId=${requestId} code=${code}`);
        await stream.writeSSE({ data: JSON.stringify({ type: 'error', code, fallback: '/search?q=' }) });
        await stream.writeSSE({ data: JSON.stringify({ type: 'done' }) });
      } finally {
        clearTimeout(timer);
        c.req.raw.signal.removeEventListener('abort', onClientAbort);
      }
    });
  },
);

export { router as aiRouter };
