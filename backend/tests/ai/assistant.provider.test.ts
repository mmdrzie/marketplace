import { describe, it, expect, vi } from 'vitest';
import { AssistantService } from '../../src/domain/ai/AssistantService.js';
import { OpenAICompatibleProvider } from '../../src/domain/ai/provider/OpenAICompatibleProvider.js';
import { AI_LIMITS, type AiProviderConfig } from '../../src/domain/ai/config.js';
import type {
  AiAssistantInput,
  AiEvent,
  AiToolResult,
  AiToolRunner,
} from '../../src/domain/ai/types.js';

const encoder = new TextEncoder();

function providerConfig(overrides: Partial<AiProviderConfig> = {}): AiProviderConfig {
  return {
    kind: 'openai-compatible',
    provider: 'kilo',
    apiKey: 'test-key',
    baseUrl: 'https://ai-gateway.kilo.ai/api/v1',
    model: 'test-model',
    timeoutMs: 5_000,
    maxTokens: 700,
    ...overrides,
  };
}

function sseResponse(frames: string[]): Response {
  return new Response(
    new ReadableStream<Uint8Array>({
      start(controller) {
        for (const frame of frames) controller.enqueue(encoder.encode(frame));
        controller.close();
      },
    }),
    { status: 200, headers: { 'content-type': 'text/event-stream' } },
  );
}

function frame(payload: unknown): string {
  return `data: ${JSON.stringify(payload)}\n\n`;
}

function textFrame(text: string): string {
  return frame({ choices: [{ delta: { content: text }, finish_reason: null }] });
}

function toolCallFrame(id: string, name: string, args: Record<string, unknown>): string[] {
  return [
    frame({
      choices: [{
        delta: { tool_calls: [{ index: 0, id, type: 'function', function: { name, arguments: JSON.stringify(args) } }] },
        finish_reason: null,
      }],
    }),
    'data: [DONE]\n\n',
  ];
}

const toolRunner: AiToolRunner = {
  async run(name) {
    if (name !== 'search_listings') return null;
    return {
      source: 'listings',
      items: [{
        id: 'listing-1',
        type: 'listing',
        title: 'پژو ۲۰۷ ۱۴۰۲',
        price: 900_000_000,
        city: 'تهران',
        url: '/listings/listing-1',
        source: 'listings',
      }],
    } satisfies AiToolResult;
  },
};

const input: AiAssistantInput = {
  messages: [{ role: 'user', content: 'پژو ۲۰۷ زیر یک میلیارد در تهران' }],
  context: { city: 'تهران' },
};

async function collect(service: AssistantService): Promise<AiEvent[]> {
  const events: AiEvent[] = [];
  for await (const event of service.run(input, new AbortController().signal)) events.push(event);
  return events;
}

describe('AssistantService with the OpenAI-compatible provider', () => {
  it('executes a streamed tool call, returns the result to the model and emits ranked results', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(sseResponse(toolCallFrame('call_1', 'search_listings', { brand: 'peugeot' })))
      .mockResolvedValueOnce(sseResponse([textFrame('یک پژو ۲۰۷ پیدا شد.'), 'data: [DONE]\n\n']));
    vi.stubGlobal('fetch', fetchMock);

    try {
      const service = new AssistantService(new OpenAICompatibleProvider(providerConfig()), toolRunner);
      const events = await collect(service);

      expect(events.map((event) => event.type)).toEqual([
        'intent', 'source_start', 'source_done', 'token', 'results', 'done',
      ]);
      expect(events).toContainEqual({ type: 'source_done', source: 'listings', count: 1 });
      expect(events).toContainEqual({ type: 'token', text: 'یک پژو ۲۰۷ پیدا شد.' });
      expect(events.find((event) => event.type === 'results')).toMatchObject({
        items: [{ id: 'listing-1', source: 'listings', matchScore: expect.any(Number) }],
      });

      expect(fetchMock).toHaveBeenCalledTimes(2);
      const secondBody = JSON.parse(
        String((fetchMock.mock.calls[1] as unknown as [string, RequestInit])[1].body),
      );
      expect(secondBody.messages.some((message: { role: string }) => message.role === 'system')).toBe(true);
      expect(secondBody.messages[0]).toMatchObject({
        role: 'system',
        content: expect.stringContaining('مشاور خودرو'),
      });
      expect(secondBody.messages[1]).toMatchObject({ role: 'user' });
      expect(secondBody.messages[2]).toEqual({
        role: 'assistant',
        content: null,
        tool_calls: [{
          id: 'call_1',
          type: 'function',
          function: { name: 'search_listings', arguments: '{"brand":"peugeot"}' },
        }],
      });
      expect(secondBody.messages[3]).toMatchObject({
        role: 'tool',
        tool_call_id: 'call_1',
        content: expect.stringContaining('<TOOL_RESULT source="listings">'),
      });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('never exceeds the existing three-round tool limit', async () => {
    const fetchMock = vi.fn(async () => sseResponse(
      toolCallFrame(`call_${Math.random()}`, 'search_listings', {}),
    ));
    vi.stubGlobal('fetch', fetchMock);

    try {
      const service = new AssistantService(new OpenAICompatibleProvider(providerConfig()));
      const events = await collect(service);

      expect(fetchMock).toHaveBeenCalledTimes(AI_LIMITS.maxToolRounds);
      expect(events.filter((event) => event.type === 'source_start')).toHaveLength(AI_LIMITS.maxToolRounds);
      expect(events.at(-1)).toEqual({ type: 'done' });
    } finally {
      vi.unstubAllGlobals();
    }
    // The default tool runner hits the repository once per round, so three
    // rounds can exceed Vitest's 5s default on a cold database.
  }, 15_000);

  it('normalizes an upstream rate limit into a client-safe error code', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('quota', { status: 429 })));

    try {
      const service = new AssistantService(new OpenAICompatibleProvider(providerConfig()));
      const events = await collect(service);

      expect(events.map((event) => event.type)).toEqual(['intent', 'error', 'done']);
      expect(events[1]).toMatchObject({ type: 'error', code: 'ai_rate_limit' });
      expect((events[1] as { fallback?: string }).fallback).toContain('/search?q=');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('normalizes an invalid key into ai_auth', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('nope', { status: 401 })));

    try {
      const service = new AssistantService(new OpenAICompatibleProvider(providerConfig()));
      const events = await collect(service);

      expect(events[1]).toMatchObject({ type: 'error', code: 'ai_auth' });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('keeps the repository-backed local assistant when no key is configured', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const runner = vi.fn(toolRunner.run);

    try {
      const service = new AssistantService(
        new OpenAICompatibleProvider(providerConfig({ apiKey: '' })),
        { run: runner } satisfies AiToolRunner,
      );
      const events = await collect(service);

      expect(fetchMock).not.toHaveBeenCalled();
      expect(runner).toHaveBeenCalled();
      expect(events[0]).toMatchObject({ type: 'intent' });
      expect(events).toContainEqual({ type: 'source_start', source: 'listings' });
      expect(events.some((event) => event.type === 'token')).toBe(true);
      expect(events.some((event) => event.type === 'results')).toBe(true);
      expect(events.find((event) => event.type === 'error')).toBeUndefined();
      expect(events.at(-1)).toEqual({ type: 'done' });
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
