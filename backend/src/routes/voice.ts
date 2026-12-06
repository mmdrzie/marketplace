import { Hono } from 'hono';
import type { Context } from 'hono';
import { config } from '../config/index.js';
import { ErrorCode } from '../shared/index.js';
import { rateLimiter } from '../middleware/rateLimiter.js';

const router = new Hono();

function errorResponse(
  c: Context,
  status: 400 | 413 | 502 | 503 | 504,
  code: string,
  message: string,
) {
  return c.json({ success: false, error: { code, message } }, status);
}

/**
 * GET /voice/health — whether this backend can reach the STT sidecar.
 * Ops-only: useful on a deployed API where the sidecar may be missing.
 */
router.get('/health', async (c) => {
  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(),
    Math.min(config.stt.timeoutMs, 3000),
  );
  try {
    const upstream = await fetch(`${config.stt.serviceUrl}/health`, {
      signal: controller.signal,
    });
    const data = (await upstream.json().catch(() => null)) as
      | { ok?: unknown; model?: unknown; sampleRate?: unknown }
      | null;
    if (!upstream.ok || data?.ok !== true) {
      return errorResponse(
        c,
        503,
        ErrorCode.STT_UNAVAILABLE,
        'Speech recognition is unavailable.',
      );
    }
    return c.json({
      success: true,
      data: {
        ok: true,
        sampleRate: data.sampleRate ?? null,
      },
    });
  } catch (error) {
    console.warn(
      `[voice] health unavailable reason=${
        error instanceof Error ? error.name : 'unknown'
      }`,
    );
    return errorResponse(
      c,
      503,
      ErrorCode.STT_UNAVAILABLE,
      'Speech recognition is unavailable.',
    );
  } finally {
    clearTimeout(timer);
  }
});

/**
 * POST /voice/transcribe — raw 16 kHz mono PCM16 WAV.
 *
 * The browser records audio; this route forwards it to the local free Vosk
 * service. Audio and transcript text are never logged. The Vosk service is
 * intentionally not exposed to the browser, so it stays behind auth/rate
 * limits and the same origin as the rest of the API.
 */
router.post('/transcribe', rateLimiter('voice'), async (c) => {
  const requestId = String(c.get('requestId') ?? 'unknown');
  const contentType = (c.req.header('content-type') ?? '').toLowerCase();
  if (!contentType.includes('audio/wav') && !contentType.includes('application/octet-stream')) {
    return errorResponse(
      c,
      400,
      ErrorCode.STT_INVALID_AUDIO,
      'Expected a WAV audio body.',
    );
  }

  const declaredLength = Number(c.req.header('content-length') ?? '0');
  if (Number.isFinite(declaredLength) && declaredLength > config.stt.maxBytes) {
    return errorResponse(
      c,
      413,
      ErrorCode.STT_INVALID_AUDIO,
      'Audio clip is too large.',
    );
  }

  let body: ArrayBuffer;
  try {
    body = await c.req.arrayBuffer();
  } catch {
    return errorResponse(c, 400, ErrorCode.STT_INVALID_AUDIO, 'Could not read audio.');
  }

  if (body.byteLength === 0) {
    return errorResponse(c, 400, ErrorCode.STT_INVALID_AUDIO, 'Audio is empty.');
  }
  if (body.byteLength > config.stt.maxBytes) {
    return errorResponse(
      c,
      413,
      ErrorCode.STT_INVALID_AUDIO,
      'Audio clip is too large.',
    );
  }

  const started = performance.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.stt.timeoutMs);
  try {
    const upstream = await fetch(`${config.stt.serviceUrl}/transcribe`, {
      method: 'POST',
      headers: {
        'Content-Type': 'audio/wav',
        'X-Request-Id': requestId,
        ...(config.stt.sharedSecret
          ? { 'X-STT-Secret': config.stt.sharedSecret }
          : {}),
      },
      body,
      signal: controller.signal,
    });
    const data = (await upstream.json().catch(() => null)) as
      | { text?: unknown; error?: unknown }
      | null;

    if (!upstream.ok) {
      if (upstream.status === 413) {
        return errorResponse(
          c,
          413,
          ErrorCode.STT_INVALID_AUDIO,
          'Audio clip is too long.',
        );
      }
      if (upstream.status === 400) {
        return errorResponse(
          c,
          400,
          ErrorCode.STT_INVALID_AUDIO,
          'Invalid WAV audio.',
        );
      }
      console.warn(
        `[voice] stt upstream status=${upstream.status} requestId=${requestId}`,
      );
      return errorResponse(
        c,
        503,
        ErrorCode.STT_UNAVAILABLE,
        'Speech recognition is unavailable.',
      );
    }

    const text = typeof data?.text === 'string' ? data.text.trim() : '';
    if (!text) {
      return errorResponse(
        c,
        400,
        ErrorCode.STT_INVALID_AUDIO,
        'No speech was recognized.',
      );
    }

    console.info(
      `[voice] transcribed requestId=${requestId} bytes=${body.byteLength} ` +
        `ms=${Math.round(performance.now() - started)} chars=${text.length}`,
    );
    return c.json({
      success: true,
      data: { text },
    });
  } catch (error) {
    if (controller.signal.aborted) {
      return errorResponse(
        c,
        504,
        ErrorCode.STT_TIMEOUT,
        'Speech recognition timed out.',
      );
    }
    console.warn(
      `[voice] stt unavailable requestId=${requestId} ` +
        `reason=${error instanceof Error ? error.name : 'unknown'}`,
    );
    return errorResponse(
      c,
      503,
      ErrorCode.STT_UNAVAILABLE,
      'Speech recognition is unavailable.',
    );
  } finally {
    clearTimeout(timer);
  }
});

export { router as voiceRouter };
