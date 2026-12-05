import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { AI_CONVERSATION_STORAGE_KEY, useAssistantStream } from './useAssistantStream';
import type { AiChatMessage } from '@/types/ai';

const fetchMock = vi.hoisted(() => vi.fn());

function frame(payload: string): string {
  return `data: ${payload}\n\n`;
}

function bodyFrom(chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
}

function responseWith(chunks: string[]): Response {
  return {
    ok: true,
    status: 200,
    body: bodyFrom(chunks),
    json: vi.fn().mockResolvedValue({}),
  } as unknown as Response;
}

/** Stream that yields `first`, then waits until `release()` is called. */
function gatedStream(first: string[], second: string[]) {
  const encoder = new TextEncoder();
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      controller = c;
      for (const chunk of first) c.enqueue(encoder.encode(chunk));
    },
    async pull() {
      await gate;
      for (const chunk of second) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
  return { body, release: () => release() };
}

/** Stream that emits one token and hangs until `fail()` errors it. */
function hangingStream() {
  const encoder = new TextEncoder();
  let fail!: () => void;
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode(frame('{"type":"token","text":"1234567890"}')));
      fail = () => controller.error(new DOMException('Aborted', 'AbortError'));
    },
  });
  return { body, fail: () => fail() };
}

function stored(): AiChatMessage[] {
  const raw = window.sessionStorage.getItem(AI_CONVERSATION_STORAGE_KEY);
  return raw ? (JSON.parse(raw) as AiChatMessage[]) : [];
}

describe('useAssistantStream', () => {
  const originalApiUrl = process.env.NEXT_PUBLIC_API_URL;

  beforeEach(() => {
    vi.clearAllMocks();
    window.sessionStorage.clear();
    process.env.NEXT_PUBLIC_API_URL = 'https://api.example';
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    if (originalApiUrl === undefined) delete process.env.NEXT_PUBLIC_API_URL;
    else process.env.NEXT_PUBLIC_API_URL = originalApiUrl;
  });

  it('posts to the assistant endpoint with the new user turn and city context', async () => {
    fetchMock.mockResolvedValue(responseWith([frame('{"type":"done"}')]));
    const { result } = renderHook(() => useAssistantStream());

    await act(async () => {
      await result.current.send('پیدا کن', 'تهران');
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.example/api/v1/ai/assistant');
    expect(init.method).toBe('POST');
    expect(init.credentials).toBe('include');
    expect(JSON.parse(init.body as string)).toEqual({
      messages: [{ role: 'user', content: 'پیدا کن' }],
      context: { city: 'تهران' },
    });
    expect((init.signal as AbortSignal).aborted).toBe(false);
  });

  it('posts the requested voice mode at the AI boundary', async () => {
    fetchMock.mockResolvedValue(responseWith([frame('{"type":"done"}')]));
    const { result } = renderHook(() => useAssistantStream());

    await act(async () => {
      await result.current.send('سلام', undefined, { mode: 'voice' });
    });

    const body = JSON.parse(
      (fetchMock.mock.calls[0] as [string, RequestInit])[1].body as string,
    );
    expect(body.mode).toBe('voice');
    expect(body.messages).toEqual([{ role: 'user', content: 'سلام' }]);
  });

  it('omits context when no city is given and ignores empty input', async () => {
    fetchMock.mockResolvedValue(responseWith([frame('{"type":"done"}')]));
    const { result } = renderHook(() => useAssistantStream());

    await act(async () => {
      await result.current.send('   ');
    });
    expect(fetchMock).not.toHaveBeenCalled();

    await act(async () => {
      await result.current.send('سلام');
    });
    expect(JSON.parse((fetchMock.mock.calls[0] as [string, RequestInit])[1].body as string)).toEqual({
      messages: [{ role: 'user', content: 'سلام' }],
    });
  });

  it('hydrates previous turns from sessionStorage and sends the full history', async () => {
    const history: AiChatMessage[] = [
      { role: 'user', content: 'قبلی' },
      { role: 'assistant', content: 'پاسخ قبلی' },
    ];
    window.sessionStorage.setItem(AI_CONVERSATION_STORAGE_KEY, JSON.stringify(history));
    fetchMock.mockResolvedValue(responseWith([frame('{"type":"done"}')]));
    const { result } = renderHook(() => useAssistantStream());
    await act(async () => {});

    expect(result.current.messages).toEqual(history);
    await act(async () => {
      await result.current.send('جدید');
    });

    expect(JSON.parse((fetchMock.mock.calls[0] as [string, RequestInit])[1].body as string)).toEqual({
      messages: [...history, { role: 'user', content: 'جدید' }],
    });
  });

  it('retries the last prompt without duplicating the user message or stale answer', async () => {
    const failed: AiChatMessage[] = [
      { role: 'user', content: 'سوال' },
      { role: 'assistant', content: 'پاسخ ناقص' },
    ];
    window.sessionStorage.setItem(AI_CONVERSATION_STORAGE_KEY, JSON.stringify(failed));
    fetchMock.mockResolvedValue(responseWith([frame('{"type":"done"}')]));
    const { result } = renderHook(() => useAssistantStream());
    await act(async () => {});

    await act(async () => {
      await result.current.send('سوال', undefined, { retry: true });
    });

    const body = JSON.parse(
      (fetchMock.mock.calls[0] as [string, RequestInit])[1].body as string,
    );
    expect(body.messages).toEqual([{ role: 'user', content: 'سوال' }]);
    expect(result.current.messages.filter((m) => m.role === 'user')).toHaveLength(1);
  });

  it('accumulates tokens, filters, source states and real results, then commits the answer', async () => {
    const item = {
      id: '42',
      type: 'listing',
      title: 'خودرو',
      price: '۱۰ میلیون',
      url: '/listings/42',
      matchScore: 0.87,
      source: 'listings',
    };
    fetchMock.mockResolvedValue(
      responseWith([
        frame('{"type":"intent","filters":[{"key":"city","label":"شهر","value":"تهران"}]}'),
        frame('{"type":"source_start","source":"listings"}'),
        frame('{"type":"source_done","source":"listings","count":1}'),
        frame('{"type":"token","text":"نتیجه "}'),
        frame('{"type":"token","text":"یافت شد"}'),
        frame(JSON.stringify({ type: 'results', items: [item] })),
        frame('{"type":"done"}'),
      ]),
    );
    const { result } = renderHook(() => useAssistantStream());

    await act(async () => {
      await result.current.send('خودرو');
    });

    expect(result.current.status).toBe('done');
    expect(result.current.assistantText).toBe('نتیجه یافت شد');
    expect(result.current.filters).toEqual([
      { key: 'city', label: 'شهر', value: 'تهران' },
    ]);
    expect(result.current.sources).toEqual([
      { source: 'listings', state: 'done', count: 1 },
    ]);
    expect(result.current.results).toEqual([item]);
    expect(result.current.messages).toEqual([
      { role: 'user', content: 'خودرو' },
      { role: 'assistant', content: 'نتیجه یافت شد' },
    ]);
    expect(stored()).toEqual(result.current.messages);
  });

  it('moves through searching and streaming states while the stream is open', async () => {
    const gated = gatedStream(
      [frame('{"type":"intent","filters":[]}')],
      [frame('{"type":"token","text":"در حال"}'), frame('{"type":"done"}')],
    );
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      body: gated.body,
    } as unknown as Response);
    const { result } = renderHook(() => useAssistantStream());

    let pending!: Promise<void>;
    act(() => {
      pending = result.current.send('سوال');
    });
    await act(async () => {});
    expect(result.current.status).toBe('searching');

    await act(async () => {
      gated.release();
      await pending;
    });
    expect(result.current.status).toBe('done');
    expect(result.current.assistantText).toBe('در حال');
  });

  it('surfaces error events with fallbacks and never invents results', async () => {
    fetchMock.mockResolvedValue(
      responseWith([
        frame('{"type":"token","text":"بخشی"}'),
        frame('{"type":"error","code":"RATE_LIMIT","fallback":"جستجوی معمولی"}'),
        frame('{"type":"done"}'),
      ]),
    );
    const { result } = renderHook(() => useAssistantStream());

    await act(async () => {
      await result.current.send('سوال');
    });

    expect(result.current.status).toBe('error');
    expect(result.current.error).toEqual({
      code: 'RATE_LIMIT',
      fallback: 'جستجوی معمولی',
    });
    expect(result.current.results).toEqual([]);
    expect(result.current.messages).toEqual([
      { role: 'user', content: 'سوال' },
      { role: 'assistant', content: 'بخشی' },
    ]);
  });

  it('maps HTTP and network failures to an error state', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 503,
      json: async () => ({ error: { code: 'UPSTREAM', fallback: 'دوباره تلاش کنید' } }),
    } as unknown as Response);
    const { result } = renderHook(() => useAssistantStream());

    await act(async () => {
      await result.current.send('یک');
    });
    expect(result.current.status).toBe('error');
    expect(result.current.error).toEqual({
      code: 'UPSTREAM',
      fallback: 'دوباره تلاش کنید',
    });

    fetchMock.mockRejectedValueOnce(new Error('offline'));
    await act(async () => {
      await result.current.send('دو');
    });
    expect(result.current.status).toBe('error');
    expect(result.current.error).toEqual({ code: 'NETWORK_ERROR' });
  });

  it('stop() aborts the request and commits the partial answer', async () => {
    const hanging = hangingStream();
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      body: hanging.body,
    } as unknown as Response);
    const { result } = renderHook(() => useAssistantStream());

    let pending!: Promise<void>;
    await act(async () => {
      pending = result.current.send('سوال');
    });
    const signal = (fetchMock.mock.calls[0] as [string, RequestInit])[1].signal as AbortSignal;

    act(() => {
      result.current.stop();
    });
    expect(signal.aborted).toBe(true);
    expect(result.current.status).toBe('idle');
    expect(result.current.messages).toEqual([
      { role: 'user', content: 'سوال' },
      { role: 'assistant', content: '1234567890' },
    ]);

    hanging.fail();
    await act(async () => {
      await pending;
    });
  });

  it('reset() clears all state and persisted conversation', async () => {
    fetchMock.mockResolvedValue(
      responseWith([frame('{"type":"token","text":"پاسخ"}'), frame('{"type":"done"}')]),
    );
    const { result } = renderHook(() => useAssistantStream());
    await act(async () => {
      await result.current.send('سوال');
    });
    expect(stored()).toHaveLength(2);

    act(() => {
      result.current.reset();
    });
    expect(result.current).toMatchObject({
      messages: [],
      assistantText: '',
      status: 'idle',
      filters: [],
      sources: [],
      results: [],
      error: null,
    });
    expect(window.sessionStorage.getItem(AI_CONVERSATION_STORAGE_KEY)).toBeNull();
  });

  it('setStatus() lets the voice layer drive the status', () => {
    const { result } = renderHook(() => useAssistantStream());
    act(() => {
      result.current.setStatus('listening');
    });
    expect(result.current.status).toBe('listening');
    act(() => {
      result.current.setStatus('speaking');
    });
    expect(result.current.status).toBe('speaking');
  });

  it('ignores malformed frames and tolerates corrupt sessionStorage', async () => {
    window.sessionStorage.setItem(AI_CONVERSATION_STORAGE_KEY, '{not json');
    fetchMock.mockResolvedValue(
      responseWith(['data: not-json\n\n', frame('{"type":"surprise"}'), frame('{"type":"done"}')]),
    );
    const { result } = renderHook(() => useAssistantStream());

    await act(async () => {
      await result.current.send('سوال');
    });
    expect(result.current.status).toBe('done');
    expect(result.current.results).toEqual([]);
    expect(result.current.messages).toEqual([{ role: 'user', content: 'سوال' }]);
  });

  it('does not finalize a stream error as a successful answer', async () => {
    fetchMock.mockResolvedValue(
      responseWith([
        frame('{"type":"token","text":"پاسخ ناقص"}'),
        frame('{"type":"error","code":"STREAM_FAILED"}'),
      ]),
    );
    const { result } = renderHook(() => useAssistantStream());

    await act(async () => {
      await result.current.send('سوال');
    });

    expect(result.current.status).toBe('error');
    expect(result.current.error?.code).toBe('STREAM_FAILED');
    // No turn id means the partial text can never be handed to Cilla as a
    // successful final answer.
    expect(result.current.finalizedTurnId).toBeNull();
  });

  it('exposes a unique finalized turn id for each completed answer', async () => {
    const gated = gatedStream(
      [frame('{"type":"intent","filters":[]}')],
      [frame('{"type":"token","text":"پاسخ دوم"}'), frame('{"type":"done"}')],
    );
    fetchMock
      .mockResolvedValueOnce(
        responseWith([frame('{"type":"token","text":"پاسخ اول"}'), frame('{"type":"done"}')]),
      )
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        body: gated.body,
      } as unknown as Response);
    const { result } = renderHook(() => useAssistantStream());

    expect(result.current.finalizedTurnId).toBeNull();
    await act(async () => {
      await result.current.send('اول');
    });
    const first = result.current.finalizedTurnId;
    expect(first).not.toBeNull();

    // Starting a new request clears eligibility until its own finalization.
    let pending!: Promise<void>;
    act(() => {
      pending = result.current.send('دوم');
    });
    await act(async () => {});
    expect(result.current.finalizedTurnId).toBeNull();
    await act(async () => {
      gated.release();
      await pending;
    });
    const second = result.current.finalizedTurnId;
    expect(second).not.toBeNull();
    expect(second).not.toBe(first);
  });
});
