import { describe, it, expect, vi } from 'vitest';
import { OpenAICompatibleProvider } from '../../src/domain/ai/provider/OpenAICompatibleProvider.js';
import { AiProviderError } from '../../src/domain/ai/errors.js';
import type { AiProviderConfig } from '../../src/domain/ai/config.js';
import type { AiProviderEvent, AiProviderRequest } from '../../src/domain/ai/types.js';

const encoder = new TextEncoder();

function makeConfig(overrides: Partial<AiProviderConfig> = {}): AiProviderConfig {
  return {
    kind: 'openai-compatible',
    provider: 'test',
    apiKey: 'test-key',
    baseUrl: 'https://example.test/v1',
    model: 'test-model',
    timeoutMs: 5_000,
    maxTokens: 700,
    ...overrides,
  };
}

function makeRequest(overrides: Partial<AiProviderRequest> = {}): AiProviderRequest {
  return {
    system: 'system prompt',
    messages: [{ role: 'user', content: 'سلام' }],
    tools: [],
    signal: new AbortController().signal,
    maxTokens: 128,
    ...overrides,
  };
}

function sseResponse(chunks: (string | Uint8Array)[], status = 200): Response {
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(typeof chunk === 'string' ? encoder.encode(chunk) : chunk);
      }
      controller.close();
    },
  });
  return new Response(stream, { status, headers: { 'content-type': 'text/event-stream' } });
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function frame(payload: unknown): string {
  return `data: ${JSON.stringify(payload)}\n\n`;
}

function textDelta(content: string): unknown {
  return { choices: [{ delta: { content }, finish_reason: null }] };
}

async function collect(
  provider: OpenAICompatibleProvider,
  request: AiProviderRequest = makeRequest(),
): Promise<AiProviderEvent[]> {
  const events: AiProviderEvent[] = [];
  for await (const event of provider.stream(request)) events.push(event);
  return events;
}

function fetchOnce(response: Response | (() => Response)) {
  return vi.fn(async () => (typeof response === 'function' ? response() : response));
}

describe('OpenAICompatibleProvider — text streaming', () => {
  it('streams text deltas and terminates on [DONE]', async () => {
    const fetchMock = fetchOnce(
      sseResponse([frame(textDelta('سلام')), frame(textDelta(' دنیا')), 'data: [DONE]\n\n']),
    );
    const provider = new OpenAICompatibleProvider(makeConfig(), fetchMock);

    const events = await collect(provider);

    expect(events).toEqual([
      { kind: 'text', text: 'سلام' },
      { kind: 'text', text: ' دنیا' },
      { kind: 'done' },
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://example.test/v1/chat/completions');
    expect(init.headers).toMatchObject({ authorization: 'Bearer test-key' });
    const body = JSON.parse(String(init.body));
    expect(body).toMatchObject({ model: 'test-model', stream: true, max_tokens: 128 });
    expect(body.messages).toEqual([
      { role: 'system', content: 'system prompt' },
      { role: 'user', content: 'سلام' },
    ]);
  });

  it('preserves Persian UTF-8 split inside a multi-byte character', async () => {
    const payload = frame(textDelta('سلام دنیا')) + 'data: [DONE]\n\n';
    const bytes = encoder.encode(payload);
    const prefixBytes = encoder.encode('data: {"choices":[{"delta":{"content":"');
    // "س" is two bytes in UTF-8: cut between them.
    const cut = prefixBytes.length + 1;
    const provider = new OpenAICompatibleProvider(
      makeConfig(),
      fetchOnce(sseResponse([bytes.slice(0, cut), bytes.slice(cut)])),
    );

    const events = await collect(provider);

    expect(events.filter((e) => e.kind === 'text')).toEqual([{ kind: 'text', text: 'سلام دنیا' }]);
    expect(events.at(-1)).toEqual({ kind: 'done' });
  });

  it('handles several frames in one chunk and frames split across chunks', async () => {
    const payload =
      frame(textDelta('یک')) +
      frame(textDelta('دو')) +
      frame(textDelta('سه')) +
      'data: [DONE]\n\n';
    // Split at arbitrary character offsets, including inside JSON tokens.
    const chunks: string[] = [];
    for (let i = 0; i < payload.length; i += 7) chunks.push(payload.slice(i, i + 7));

    const provider = new OpenAICompatibleProvider(makeConfig(), fetchOnce(sseResponse(chunks)));
    const events = await collect(provider);

    expect(events).toEqual([
      { kind: 'text', text: 'یک' },
      { kind: 'text', text: 'دو' },
      { kind: 'text', text: 'سه' },
      { kind: 'done' },
    ]);
  });

  it('accepts CRLF frames and streams that end without a trailing newline', async () => {
    const crlf = `data: ${JSON.stringify(textDelta('CRLF'))}\r\n\r\n`;
    const tail = `data: ${JSON.stringify(textDelta('بی‌خط'))}`;
    const provider = new OpenAICompatibleProvider(makeConfig(), fetchOnce(sseResponse([crlf, tail])));

    const events = await collect(provider);

    expect(events).toEqual([
      { kind: 'text', text: 'CRLF' },
      { kind: 'text', text: 'بی‌خط' },
      { kind: 'done' },
    ]);
  });

  it('ignores comments, keep-alives and non-JSON frames', async () => {
    const provider = new OpenAICompatibleProvider(
      makeConfig(),
      fetchOnce(
        sseResponse([
          ': heartbeat\n\n',
          'data: not-json\n\n',
          frame({ choices: [] }),
          frame(textDelta('متن')),
          'data: [DONE]\n\n',
        ]),
      ),
    );

    const events = await collect(provider);

    expect(events).toEqual([{ kind: 'text', text: 'متن' }, { kind: 'done' }]);
  });

  it('supports a non-streaming JSON response instead of SSE', async () => {
    const provider = new OpenAICompatibleProvider(
      makeConfig(),
      fetchOnce(jsonResponse({ choices: [{ message: { content: 'پاسخ کامل' } }] })),
    );

    const events = await collect(provider);

    expect(events).toEqual([{ kind: 'text', text: 'پاسخ کامل' }, { kind: 'done' }]);
  });
});

describe('OpenAICompatibleProvider — tool calls', () => {
  it('accumulates a tool call split into id/name/arguments fragments', async () => {
    const provider = new OpenAICompatibleProvider(
      makeConfig(),
      fetchOnce(
        sseResponse([
          frame({
            choices: [{
              delta: {
                tool_calls: [{
                  index: 0,
                  id: 'call_1',
                  type: 'function',
                  function: { name: 'search_', arguments: '' },
                }],
              },
              finish_reason: null,
            }],
          }),
          frame({
            choices: [{
              delta: {
                tool_calls: [{ index: 0, function: { name: 'listings', arguments: '{"bra' } }],
              },
            }],
          }),
          frame({
            choices: [{
              delta: {
                tool_calls: [{ index: 0, function: { arguments: 'nd":"toyota"}' } }],
              },
            }],
          }),
          frame({ choices: [{ delta: {}, finish_reason: 'tool_calls' }] }),
          'data: [DONE]\n\n',
        ]),
      ),
    );

    const events = await collect(provider);

    expect(events).toEqual([
      { kind: 'tool_use', id: 'call_1', name: 'search_listings', input: { brand: 'toyota' } },
      { kind: 'done' },
    ]);
  });

  it('emits multiple completed tool calls in index order', async () => {
    const provider = new OpenAICompatibleProvider(
      makeConfig(),
      fetchOnce(
        sseResponse([
          frame({
            choices: [{
              delta: {
                tool_calls: [
                  { index: 0, id: 'call_a', function: { name: 'search_parts', arguments: '{"q":"' } },
                  { index: 1, id: 'call_b', function: { name: 'search_workshops', arguments: '{"city":' } },
                ],
              },
            }],
          }),
          frame({
            choices: [{
              delta: {
                tool_calls: [
                  { index: 1, function: { arguments: '"تهران"}' } },
                  { index: 0, function: { arguments: 'لنت"}' } },
                ],
              },
            }],
          }),
          'data: [DONE]\n\n',
        ]),
      ),
    );

    const events = await collect(provider);

    expect(events).toEqual([
      { kind: 'tool_use', id: 'call_a', name: 'search_parts', input: { q: 'لنت' } },
      { kind: 'tool_use', id: 'call_b', name: 'search_workshops', input: { city: 'تهران' } },
      { kind: 'done' },
    ]);
  });

  it('translates assistant tool calls and tool results into OpenAI messages', async () => {
    const fetchMock = fetchOnce(sseResponse([frame(textDelta('انجام شد')), 'data: [DONE]\n\n']));
    const provider = new OpenAICompatibleProvider(makeConfig(), fetchMock);

    await collect(
      provider,
      makeRequest({
        messages: [
          { role: 'user', content: 'تویوتا زیر ۵۰۰ میلیون' },
          {
            role: 'assistant',
            content: [
              { type: 'text', text: 'جستجو می‌کنم' },
              { type: 'tool_use', id: 'call_1', name: 'search_listings', input: { brand: 'toyota' } },
            ],
          },
          {
            role: 'user',
            content: [{ type: 'tool_result', tool_use_id: 'call_1', content: '<TOOL_RESULT source="listings">[]</TOOL_RESULT>' }],
          },
        ],
      }),
    );

    const body = JSON.parse(String((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body));
    expect(body.messages).toEqual([
      { role: 'system', content: 'system prompt' },
      { role: 'user', content: 'تویوتا زیر ۵۰۰ میلیون' },
      {
        role: 'assistant',
        content: 'جستجو می‌کنم',
        tool_calls: [{
          id: 'call_1',
          type: 'function',
          function: { name: 'search_listings', arguments: '{"brand":"toyota"}' },
        }],
      },
      {
        role: 'tool',
        tool_call_id: 'call_1',
        content: '<TOOL_RESULT source="listings">[]</TOOL_RESULT>',
      },
    ]);
  });

  it('translates multiple tool results with their own tool_call_id', async () => {
    const fetchMock = fetchOnce(sseResponse(['data: [DONE]\n\n']));
    const provider = new OpenAICompatibleProvider(makeConfig(), fetchMock);

    await collect(
      provider,
      makeRequest({
        messages: [
          { role: 'user', content: 'لنت و تعمیرگاه' },
          {
            role: 'assistant',
            content: [
              { type: 'tool_use', id: 'call_a', name: 'search_parts', input: { q: 'لنت' } },
              { type: 'tool_use', id: 'call_b', name: 'search_workshops', input: { city: 'تهران' } },
            ],
          },
          {
            role: 'user',
            content: [
              { type: 'tool_result', tool_use_id: 'call_a', content: 'A' },
              { type: 'tool_result', tool_use_id: 'call_b', content: 'B' },
            ],
          },
        ],
      }),
    );

    const body = JSON.parse(String((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body));
    expect(body.messages).toEqual([
      { role: 'system', content: 'system prompt' },
      { role: 'user', content: 'لنت و تعمیرگاه' },
      {
        role: 'assistant',
        content: null,
        tool_calls: [
          { id: 'call_a', type: 'function', function: { name: 'search_parts', arguments: '{"q":"لنت"}' } },
          { id: 'call_b', type: 'function', function: { name: 'search_workshops', arguments: '{"city":"تهران"}' } },
        ],
      },
      { role: 'tool', tool_call_id: 'call_a', content: 'A' },
      { role: 'tool', tool_call_id: 'call_b', content: 'B' },
    ]);
  });

  it('maps internal tool definitions to OpenAI function tools', async () => {
    const fetchMock = fetchOnce(sseResponse(['data: [DONE]\n\n']));
    const provider = new OpenAICompatibleProvider(makeConfig(), fetchMock);

    await collect(
      provider,
      makeRequest({
        tools: [{
          name: 'search_listings',
          description: 'جستجوی آگهی',
          input_schema: {
            type: 'object',
            properties: { brand: { type: 'string' } },
            required: ['brand'],
          },
        }],
      }),
    );

    const body = JSON.parse(String((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body));
    expect(body.tools).toEqual([{
      type: 'function',
      function: {
        name: 'search_listings',
        description: 'جستجوی آگهی',
        parameters: {
          type: 'object',
          properties: { brand: { type: 'string' } },
          required: ['brand'],
        },
      },
    }]);
  });

  it('rejects invalid JSON tool arguments instead of executing a guessed call', async () => {
    const provider = new OpenAICompatibleProvider(
      makeConfig(),
      fetchOnce(
        sseResponse([
          frame({
            choices: [{
              delta: {
                tool_calls: [{ index: 0, id: 'call_1', function: { name: 'search_listings', arguments: '{"brand":' } }],
              },
            }],
          }),
          'data: [DONE]\n\n',
        ]),
      ),
    );

    await expect(collect(provider)).rejects.toMatchObject({
      name: 'AiProviderError',
      code: 'ai_bad_response',
    });
  });

  it('rejects tool calls missing a function name', async () => {
    const provider = new OpenAICompatibleProvider(
      makeConfig(),
      fetchOnce(
        sseResponse([
          frame({
            choices: [{
              delta: { tool_calls: [{ index: 0, id: 'call_1', function: { arguments: '{}' } }] },
            }],
          }),
          'data: [DONE]\n\n',
        ]),
      ),
    );

    let error: unknown;
    try {
      await collect(provider);
    } catch (caught) {
      error = caught;
    }

    expect(error).toBeInstanceOf(AiProviderError);
    expect(error).toMatchObject({ code: 'ai_bad_response' });
  });
});

describe('OpenAICompatibleProvider — failures', () => {
  it.each([
    [401, 'ai_auth'],
    [402, 'ai_balance'],
    [429, 'ai_rate_limit'],
    [500, 'ai_unavailable'],
  ])('maps HTTP %i to %s without leaking the body', async (status, code) => {
    const provider = new OpenAICompatibleProvider(
      makeConfig(),
      fetchOnce(new Response('upstream secret', { status })),
    );

    let error: unknown;
    try {
      await collect(provider);
    } catch (caught) {
      error = caught;
    }

    expect(error).toBeInstanceOf(AiProviderError);
    expect(error).toMatchObject({ code });
    expect(String((error as Error).message)).not.toContain('upstream secret');
  });

  it('maps a mid-stream error frame to ai_stream_interrupted', async () => {
    const provider = new OpenAICompatibleProvider(
      makeConfig(),
      fetchOnce(sseResponse([frame({ error: { message: 'overloaded' } })])),
    );

    await expect(collect(provider)).rejects.toMatchObject({ code: 'ai_stream_interrupted' });
  });

  it('maps a network failure to ai_network', async () => {
    const provider = new OpenAICompatibleProvider(
      makeConfig(),
      vi.fn(async () => {
        throw new TypeError('fetch failed');
      }),
    );

    await expect(collect(provider)).rejects.toMatchObject({ code: 'ai_network' });
  });

  it('maps its own timeout to ai_timeout', async () => {
    const hangingFetch = vi.fn(
      (_url: string, init: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => {
            reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
          });
        }),
    );
    const provider = new OpenAICompatibleProvider(makeConfig({ timeoutMs: 20 }), hangingFetch);

    await expect(collect(provider)).rejects.toMatchObject({ code: 'ai_timeout' });
  });

  it('propagates an external AbortSignal as a stream interruption', async () => {
    const controller = new AbortController();
    const hangingFetch = vi.fn(
      (_url: string, init: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => {
            reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
          });
        }),
    );
    const provider = new OpenAICompatibleProvider(makeConfig(), hangingFetch);

    const promise = collect(provider, makeRequest({ signal: controller.signal }));
    setTimeout(() => controller.abort(), 10);

    await expect(promise).rejects.toMatchObject({ code: 'ai_stream_interrupted' });
  });

  it('rejects malformed JSON responses as ai_bad_response', async () => {
    const provider = new OpenAICompatibleProvider(
      makeConfig(),
      fetchOnce(new Response('not json', { status: 200, headers: { 'content-type': 'application/json' } })),
    );

    await expect(collect(provider)).rejects.toMatchObject({ code: 'ai_bad_response' });
  });

  it('rejects a successful response without a body as ai_bad_response', async () => {
    const provider = new OpenAICompatibleProvider(
      makeConfig(),
      fetchOnce(new Response(null, { status: 200, headers: { 'content-type': 'text/event-stream' } })),
    );

    await expect(collect(provider)).rejects.toMatchObject({ code: 'ai_bad_response' });
  });

  it('reports unavailable without a key and refuses to make a request', async () => {
    const fetchMock = vi.fn();
    const provider = new OpenAICompatibleProvider(makeConfig({ apiKey: '' }), fetchMock);

    expect(provider.isAvailable()).toBe(false);
    await expect(collect(provider)).rejects.toMatchObject({ code: 'ai_auth' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('allows a keyless loopback server and omits the Authorization header', async () => {
    const fetchMock = fetchOnce(sseResponse(['data: [DONE]\n\n']));
    const provider = new OpenAICompatibleProvider(
      makeConfig({ apiKey: '', baseUrl: 'http://localhost:11434/v1' }),
      fetchMock,
    );

    expect(provider.isAvailable()).toBe(true);
    await collect(provider);

    const init = (fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect(init.headers).not.toHaveProperty('authorization');
    expect(String(init.body)).toContain('"model":"test-model"');
  });
});
