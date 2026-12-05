import { describe, it, expect } from 'vitest';
import { AssistantService } from '../../src/domain/ai/AssistantService.js';
import type {
  AiAssistantInput,
  AiEvent,
  AiProvider,
  AiProviderEvent,
  AiProviderRequest,
  AiToolResult,
  AiToolRunner,
} from '../../src/domain/ai/types.js';

class FakeProvider implements AiProvider {
  readonly model = 'fake-model';
  batches: AiProviderEvent[][] = [];
  requests: AiProviderRequest[] = [];

  isAvailable(): boolean {
    return true;
  }

  async *stream(request: AiProviderRequest): AsyncIterable<AiProviderEvent> {
    this.requests.push(request);
    for (const event of this.batches.shift() ?? []) yield event;
  }
}

const input: AiAssistantInput = {
  messages: [{ role: 'user', content: 'کتاب ها را نشان بده' }],
};

async function collect(service: AssistantService): Promise<AiEvent[]> {
  const events: AiEvent[] = [];
  for await (const event of service.run(input, new AbortController().signal)) events.push(event);
  return events;
}

function tokenText(events: AiEvent[]): string {
  return events
    .filter((event): event is Extract<AiEvent, { type: 'token' }> => event.type === 'token')
    .map((event) => event.text)
    .join('');
}

describe('AssistantService — Persian quality integration', () => {
  it('normalizes completed Persian assistant text and keeps the SSE event shape', async () => {
    const provider = new FakeProvider();
    provider.batches = [[
      { kind: 'text', text: 'كتاب ها' },
      { kind: 'text', text: ' مي رود' },
      { kind: 'text', text: '?' },
    ]];

    const events = await collect(new AssistantService(provider, { run: async () => null }));

    expect(events.map((event) => event.type)).toEqual([
      'intent',
      'token',
      'results',
      'done',
    ]);
    expect(tokenText(events)).toBe('کتاب‌ها می‌رود؟');
    expect(events.find((event) => event.type === 'results')).toEqual({
      type: 'results',
      items: [],
    });
  });

  it('leaves an English-only answer unchanged', async () => {
    const provider = new FakeProvider();
    provider.batches = [[
      { kind: 'text', text: 'Hello, world!' },
      { kind: 'text', text: ' This is an API response.' },
    ]];

    const events = await collect(new AssistantService(provider, { run: async () => null }));
    expect(tokenText(events)).toBe('Hello, world! This is an API response.');
  });

  it('preserves tool calls, tool arguments and structured tool results', async () => {
    const calls: { name: string; input: unknown }[] = [];
    const toolRunner: AiToolRunner = {
      async run(name, toolInput): Promise<AiToolResult | null> {
        calls.push({ name, input: toolInput });
        if (name !== 'search_listings') return null;
        return {
          source: 'listings',
          items: [{
            id: '1',
            type: 'listing',
            title: 'تويوتا 2020',
            subtitle: 'شهر تهران',
            price: 1_250_000_000,
            city: 'تهران',
            url: '/listings/1',
            source: 'listings',
          }],
        };
      },
    };

    const provider = new FakeProvider();
    provider.batches = [
      [
        { kind: 'text', text: 'جستجو مي كنم\n' },
        { kind: 'tool_use', id: 'tu1', name: 'search_listings', input: { brand: 'تويوتا' } },
      ],
      [{ kind: 'text', text: 'يك آگهي پيدا شد.' }],
    ];

    const events = await collect(new AssistantService(provider, toolRunner));

    expect(events.map((event) => event.type)).toEqual([
      'intent',
      'token',
      'token',
      'source_start',
      'source_done',
      'token',
      'results',
      'done',
    ]);
    expect(tokenText(events)).toBe('جستجو می‌کنم\nیک آگهی پیدا شد.');
    expect(calls).toEqual([{ name: 'search_listings', input: { brand: 'تويوتا' } }]);

    // Tool arguments are not rewritten.
    expect(provider.requests[1]!.messages.at(-2)).toMatchObject({
      role: 'assistant',
      content: expect.arrayContaining([
        { type: 'text', text: 'جستجو می‌کنم\n' },
        { type: 'tool_use', id: 'tu1', name: 'search_listings', input: { brand: 'تويوتا' } },
      ]),
    });

    // Tool results stay untouched (Arabic Yeh/Kaf in the listing title is not
    // a generated answer and must not be rewritten).
    const followUp = provider.requests[1]!.messages.at(-1) as {
      content: { type: string; content: string }[];
    };
    expect(followUp.content[0]!.content).toContain('تويوتا 2020');
    expect(followUp.content[0]!.content).toContain('/listings/1');

    expect(events.find((event) => event.type === 'results')).toMatchObject({
      items: [{ id: '1', title: 'تويوتا 2020', url: '/listings/1' }],
    });
  });

  it('keeps response fields compatible when no text is generated', async () => {
    const provider = new FakeProvider();
    provider.batches = [[{ kind: 'tool_use', id: 'tu1', name: 'search_listings', input: {} }]];
    const toolRunner: AiToolRunner = {
      async run() {
        return {
          source: 'listings',
          items: [{
            id: '2',
            type: 'listing',
            title: 'آگهی تست',
            url: '/listings/2',
            source: 'listings',
          }],
        } satisfies AiToolResult;
      },
    };

    const events = await collect(new AssistantService(provider, toolRunner));
    const result = events.find((event) => event.type === 'results');
    expect(result).toMatchObject({
      type: 'results',
      items: [{
        id: '2',
        type: 'listing',
        title: 'آگهی تست',
        url: '/listings/2',
        price: undefined,
        matchScore: expect.any(Number),
        source: 'listings',
      }],
    });
    expect(events.at(-1)).toEqual({ type: 'done' });
  });
});
