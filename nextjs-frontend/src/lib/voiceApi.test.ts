import { afterEach, describe, expect, it, vi } from 'vitest';
import { resolveVoiceApiBase, transcribeVoice } from './voiceApi';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('resolveVoiceApiBase', () => {
  const local = { protocol: 'http:', hostname: 'localhost' };
  const tunnel = { protocol: 'https:', hostname: 'voice.example.test' };

  it('keeps the configured origin on localhost', () => {
    expect(resolveVoiceApiBase('http://localhost:4000/', local)).toBe(
      'http://localhost:4000',
    );
  });

  it('uses the same-origin proxy from a phone or deployed host', () => {
    expect(
      resolveVoiceApiBase('http://localhost:4000', tunnel),
    ).toBe('');
    expect(
      resolveVoiceApiBase('http://127.0.0.1:4000', {
        protocol: 'http:',
        hostname: '192.168.0.191',
      }),
    ).toBe('');
  });

  it('never mixes an HTTP API into an HTTPS page', () => {
    expect(
      resolveVoiceApiBase('http://api.example.test', tunnel),
    ).toBe('');
  });

  it('keeps a remote HTTPS API and an empty same-origin default', () => {
    expect(
      resolveVoiceApiBase('https://api.example.test/', tunnel),
    ).toBe('https://api.example.test');
    expect(resolveVoiceApiBase('', tunnel)).toBe('');
  });
});

describe('transcribeVoice', () => {
  it('posts a WAV blob and returns the transcript', async () => {
    const fetchMock = vi.fn(async () =>
      json({ success: true, data: { text: ' سلام دنیا ' } }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const text = await transcribeVoice(new Blob(['wav'], { type: 'audio/wav' }));
    expect(text).toBe('سلام دنیا');

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/v1/voice/transcribe');
    expect(init.method).toBe('POST');
    expect(init.headers).toMatchObject({ 'Content-Type': 'audio/wav' });
    expect(init.credentials).toBe('include');
  });

  it('surfaces the backend error code', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        json(
          {
            success: false,
            error: { code: 'STT_UNAVAILABLE', message: 'unavailable' },
          },
          503,
        ),
      ),
    );

    await expect(
      transcribeVoice(new Blob(['wav'], { type: 'audio/wav' })),
    ).rejects.toMatchObject({ code: 'STT_UNAVAILABLE', status: 503 });
  });

  it('rejects an empty transcript', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => json({ success: true, data: { text: '' } })),
    );

    await expect(
      transcribeVoice(new Blob(['wav'], { type: 'audio/wav' })),
    ).rejects.toMatchObject({ code: 'STT_EMPTY' });
  });

  it('maps a network failure to STT_NETWORK', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('fetch failed');
      }),
    );

    await expect(
      transcribeVoice(new Blob(['wav'], { type: 'audio/wav' })),
    ).rejects.toMatchObject({ code: 'STT_NETWORK' });
  });
});
