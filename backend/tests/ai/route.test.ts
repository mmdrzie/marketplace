import { describe, it, expect, vi, afterEach } from 'vitest';
import app from '../../src/app.js';
import type { AiEvent } from '../../src/domain/ai/types.js';

function sseResponse(events: Record<string, unknown>[]): Response {
  const body = events.map((e) => `event: ${String(e.type ?? 'message')}\ndata: ${JSON.stringify(e)}\n\n`).join('');
  return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } });
}

async function post(body: unknown, ip: string) {
  return app.request('/api/v1/ai/assistant', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': ip },
    body: JSON.stringify(body),
  });
}

function parseEvents(text: string): AiEvent[] {
  return text.split('\n\n').filter(Boolean).map((block) => {
    const line = block.split('\n').find((l) => l.startsWith('data: '));
    expect(line).toBeDefined();
    return JSON.parse(line!.slice('data: '.length)) as AiEvent;
  });
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('POST /api/v1/ai/assistant', () => {
  it('streams the documented SSE events from a mocked Anthropic response', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', 'test-key');
    vi.stubEnv('AI_MODEL', 'test-model');
    vi.spyOn(console, 'info').mockImplementation(() => {});
    const fetchMock = vi.fn(async () => sseResponse([
      { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
      { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'نتیجهایافتشد' } },
      { type: 'message_stop' },
    ]));
    vi.stubGlobal('fetch', fetchMock);

    const res = await post({ messages: [{ role: 'user', content: 'خودرو تهران' }] }, '10.1.1.1');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/event-stream');
    const events = parseEvents(await res.text());
    expect(events.map((e) => e.type)).toEqual(['intent', 'token', 'results', 'done']);
    expect(events.find((e) => e.type === 'token')).toEqual({ type: 'token', text: 'نتیجهایافتشد' });
    expect(events.find((e) => e.type === 'results')).toEqual({ type: 'results', items: [] });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const init = fetchMock.mock.calls[0]![1] as RequestInit;
    expect(JSON.parse(String(init.body)).model).toBe('test-model');
  });

  it('returns the standard validation error shape for an invalid body', async () => {
    const res = await post({ messages: [{ role: 'system', content: 'x' }] }, '10.1.1.2');
    expect(res.status).toBe(422);
    expect(await res.json()).toMatchObject({
      success: false,
      error: { code: 'VALIDATION_ERROR' },
    });
  });

  it('falls back to repository-backed results when the key is missing (no LLM call)', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', '');
    vi.spyOn(console, 'info').mockImplementation(() => {});

    const res = await post({ messages: [{ role: 'user', content: 'لنت تویوتا' }] }, '10.1.1.3');
    const events = parseEvents(await res.text());
    expect(events[0]).toMatchObject({ type: 'intent' });
    expect(events).toContainEqual({ type: 'source_start', source: 'parts' });
    expect(events.some((e) => e.type === 'token')).toBe(true);
    expect(events.some((e) => e.type === 'results')).toBe(true);
    expect(events.find((e) => e.type === 'error')).toBeUndefined();
    expect(events.at(-1)).toEqual({ type: 'done' });
  });

  it('applies the per-IP ai rate limit', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', '');
    vi.spyOn(console, 'info').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});

    // An invalid body is rejected by zValidator *after* the rate limiter has
    // counted it, so this exercises throttling without running DB-backed tools.
    let lastStatus = 200;
    for (let i = 0; i < 11; i++) {
      const res = await post({ messages: [{ role: 'system', content: 'x' }] }, '10.9.9.9');
      lastStatus = res.status;
      const body = await res.text();
      if (res.status === 429) {
        expect(res.headers.get('Retry-After')).toBeTruthy();
        expect(JSON.parse(body)).toMatchObject({ success: false, error: { code: 'RATE_LIMITED' } });
      }
    }
    expect(lastStatus).toBe(429);
  });
});
