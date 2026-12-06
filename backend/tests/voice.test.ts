import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import app from '../src/app.js';

const WAV = new Uint8Array(128).fill(1);

function post(
  body: BodyInit | null | undefined = WAV,
  contentType = 'audio/wav',
  ip = '10.20.0.1',
) {
  return app.request('/api/v1/voice/transcribe', {
    method: 'POST',
    headers: {
      'content-type': contentType,
      'x-forwarded-for': ip,
    },
    body,
  });
}

beforeEach(() => {
  vi.spyOn(console, 'info').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('POST /api/v1/voice/transcribe', () => {
  it('forwards a WAV body to the local Vosk service', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ text: 'سلام، یه ماشین می‌خوام' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const res = await post(WAV, 'audio/wav', '10.20.0.2');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      success: true,
      data: { text: 'سلام، یه ماشین می‌خوام' },
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('http://127.0.0.1:2700/transcribe');
    expect(init.method).toBe('POST');
    expect(init.headers).toMatchObject({
      'Content-Type': 'audio/wav',
    });
  });

  it('rejects an empty body and a wrong content type', async () => {
    expect((await post(new Uint8Array(0), 'audio/wav', '10.20.0.3')).status).toBe(400);
    const wrong = await post(WAV, 'application/json', '10.20.0.4');
    expect(wrong.status).toBe(400);
    expect(await wrong.json()).toMatchObject({
      success: false,
      error: { code: 'STT_INVALID_AUDIO' },
    });
  });

  it('rejects an empty transcript', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(JSON.stringify({ text: '' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      ),
    );

    const res = await post(WAV, 'audio/wav', '10.20.0.5');
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({
      success: false,
      error: { code: 'STT_INVALID_AUDIO' },
    });
  });

  it('maps an unavailable Vosk service to a clear error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(JSON.stringify({ error: 'model_unavailable' }), {
          status: 503,
        }),
      ),
    );

    const res = await post(WAV, 'audio/wav', '10.20.0.6');
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({
      success: false,
      error: { code: 'STT_UNAVAILABLE' },
    });
  });

  it('maps a network failure to STT_UNAVAILABLE', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('connect ECONNREFUSED');
      }),
    );

    const res = await post(WAV, 'audio/wav', '10.20.0.7');
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({
      success: false,
      error: { code: 'STT_UNAVAILABLE' },
    });
  });
});
