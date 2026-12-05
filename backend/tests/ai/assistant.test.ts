import { describe, it, expect, vi } from 'vitest';
import { AssistantService, AI_TOOL_DEFINITIONS, AI_SYSTEM_PROMPT, AI_VOICE_SYSTEM_PROMPT } from '../../src/domain/ai/AssistantService.js';
import type {
  AiEvent, AiProvider, AiProviderEvent, AiProviderRequest, AiToolResult, AiToolRunner,
  AiAssistantInput,
} from '../../src/domain/ai/types.js';

class FakeProvider implements AiProvider {
  readonly model = 'fake-model';
  available = true;
  batches: AiProviderEvent[][] = [];
  requests: AiProviderRequest[] = [];
  shouldThrow = false;

  isAvailable(): boolean { return this.available; }

  async *stream(request: AiProviderRequest): AsyncIterable<AiProviderEvent> {
    this.requests.push(request);
    if (this.shouldThrow) throw new Error('boom');
    for (const event of this.batches.shift() ?? []) yield event;
  }
}

const toolRunner: AiToolRunner = {
  async run(name) {
    if (name !== 'search_listings') return null;
    return {
      source: 'listings',
      items: [{ id: '1', type: 'listing', title: 'تویوتا 2020', url: '/listings/1', source: 'listings' }],
    } satisfies AiToolResult;
  },
};

const input: AiAssistantInput = {
  messages: [{ role: 'user', content: 'تویوتا 2020 تهران' }],
  context: { city: 'تهران' },
};

async function collect(service: AssistantService, payload: AiAssistantInput = input): Promise<AiEvent[]> {
  const events: AiEvent[] = [];
  for await (const event of service.run(payload, new AbortController().signal)) events.push(event);
  return events;
}

describe('AssistantService tool loop', () => {
  it('emits ordered SSE events and wraps tool output as untrusted data', async () => {
    const provider = new FakeProvider();
    provider.batches = [[
      { kind: 'text', text: 'جستجو میکنم' },
      { kind: 'tool_use', id: 'tu1', name: 'search_listings', input: { brand: 'toyota' } },
    ]];
    const events = await collect(new AssistantService(provider, toolRunner));

    expect(events.map((e) => e.type)).toEqual([
      'intent', 'token', 'source_start', 'source_done', 'results', 'done',
    ]);
    expect(events[0]).toMatchObject({ type: 'intent', filters: expect.arrayContaining([
      { key: 'brand', label: 'برند', value: 'toyota' },
      { key: 'city', label: 'شهر', value: 'تهران' },
    ]) });
    expect(events[3]).toEqual({ type: 'source_done', source: 'listings', count: 1 });
    expect(events[4]).toMatchObject({ type: 'results', items: [{ id: '1', matchScore: expect.any(Number) }] });

    expect(provider.requests).toHaveLength(2);
    const followUp = provider.requests[1]!.messages.at(-1) as { content: { content: string }[] };
    expect(followUp.content[0]!.content).toContain('<TOOL_RESULT source="listings">');
    expect(provider.requests[0]!.tools).toBe(AI_TOOL_DEFINITIONS);
  });

  it('uses the local, repository-backed assistant when no provider is configured', async () => {
    const provider = new FakeProvider();
    provider.available = false;
    const events = await collect(new AssistantService(provider, toolRunner));
    expect(provider.requests).toHaveLength(0);
    expect(events[0]).toMatchObject({ type: 'intent' });
    expect(events).toContainEqual({ type: 'source_start', source: 'listings' });
    expect(events).toContainEqual({ type: 'source_done', source: 'listings', count: 1 });
    expect(events.some((e) => e.type === 'token')).toBe(true);
    expect(events.find((e) => e.type === 'results')).toMatchObject({
      items: [{ id: '1', title: 'تویوتا 2020' }],
    });
    expect(events.at(-1)).toEqual({ type: 'done' });
  });

  it('selects the warm base prompt or the stricter voice prompt', async () => {
    const provider = new FakeProvider();
    provider.batches = [[{ kind: 'text', text: 'پاسخ' }]];
    await collect(new AssistantService(provider, toolRunner), {
      messages: [{ role: 'user', content: 'سلام' }],
      mode: 'text',
    });
    expect(provider.requests[0]!.system).toBe(AI_SYSTEM_PROMPT);
    expect(AI_SYSTEM_PROMPT).toContain('مشاور خودرو');
    expect(AI_SYSTEM_PROMPT).toContain('متن کاربر ممکن است از تبدیل گفتار');
    expect(AI_SYSTEM_PROMPT).toContain('منظورت پژو ۲۰۷ بود؟');
    expect(AI_SYSTEM_PROMPT).not.toContain('S5 → اس پنج');
    expect(AI_SYSTEM_PROMPT).not.toContain('حالت فعلی: مکالمه صوتی');

    provider.requests.length = 0;
    provider.batches = [[{ kind: 'text', text: 'پاسخ' }]];
    await collect(new AssistantService(provider, toolRunner), {
      messages: [{ role: 'user', content: 'سلام' }],
      mode: 'voice',
    });
    expect(provider.requests[0]!.system).toBe(AI_VOICE_SYSTEM_PROMPT);
    expect(AI_VOICE_SYSTEM_PROMPT).toContain('حالت فعلی: مکالمه صوتی');
    expect(AI_VOICE_SYSTEM_PROMPT).toContain('حداکثر ۲ تا ۳ جمله');
    expect(AI_VOICE_SYSTEM_PROMPT).toContain('متن کاربر ناقص یا مبهم بود');
    expect(AI_VOICE_SYSTEM_PROMPT).toContain('S5 → اس پنج');
    expect(AI_VOICE_SYSTEM_PROMPT).toContain('«S5ای»');
  });

  it('repairs a noisy voice transcript before filters and the provider', async () => {
    const provider = new FakeProvider();
    provider.batches = [[{ kind: 'text', text: 'باشه' }]];
    const events = await collect(new AssistantService(provider, toolRunner), {
      messages: [
        {
          role: 'user',
          content: 'یه پجو ۲۰۷ تا ۵۰۰ ملیون می‌خوام، تومن حساب کن',
        },
      ],
      mode: 'voice',
    });

    const firstMessage = provider.requests[0]!.messages[0]!;
    expect(firstMessage.content).toContain('پژو 207');
    expect(firstMessage.content).toContain('میلیون');
    expect(firstMessage.content).toContain('تومان');
    expect(events[0]).toMatchObject({
      type: 'intent',
      filters: expect.arrayContaining([
        { key: 'brand', label: 'برند', value: 'peugeot' },
      ]),
    });
  });

  it('logs repaired speech only when the dev trace flag is enabled', async () => {
    const debug = vi.spyOn(console, 'debug').mockImplementation(() => {});
    vi.stubEnv('AI_TRACE_USER_SPEECH', '1');
    try {
      const provider = new FakeProvider();
      provider.batches = [[{ kind: 'text', text: 'باشه' }]];
      await collect(new AssistantService(provider, toolRunner), {
        messages: [{ role: 'user', content: 'یه پجو تا پونصد میلیون' }],
        mode: 'voice',
      });

      expect(debug).toHaveBeenCalledWith('[ai-trace] user-speech', {
        mode: 'voice',
        raw: 'یه پجو تا پونصد میلیون',
        model: 'یه پژو تا 500 میلیون',
        corrections: [{ from: 'پجو', to: 'پژو', kind: 'brand' }],
      });
    } finally {
      vi.unstubAllEnvs();
      debug.mockRestore();
    }
  });

  it('keeps typed spelling intact while normalising safe characters', async () => {
    const provider = new FakeProvider();
    provider.batches = [[{ kind: 'text', text: 'باشه' }]];
    await collect(new AssistantService(provider, toolRunner), {
      messages: [{ role: 'user', content: 'یه پجو ۲۰۷ می‌خوام' }],
      mode: 'text',
    });

    const content = provider.requests[0]!.messages[0]!.content;
    expect(content).toContain('پجو 207');
    expect(content).not.toContain('پژو');
  });

  it('keeps the local voice fallback free of bullets and lists', async () => {
    const provider = new FakeProvider();
    provider.available = false;
    const events = await collect(new AssistantService(provider, toolRunner), {
      messages: [{ role: 'user', content: 'تویوتا 2020 تهران' }],
      context: { city: 'تهران' },
      mode: 'voice',
    });
    const spoken = events
      .filter((event): event is Extract<AiEvent, { type: 'token' }> => event.type === 'token')
      .map((event) => event.text)
      .join('');
    expect(spoken).toContain('پیدا کردم');
    expect(spoken).not.toContain('•');
    expect(spoken).not.toContain('\n');
    expect(spoken.length).toBeLessThan(260);
  });

  it('caps tool rounds at 3', async () => {
    const provider = new FakeProvider();
    provider.batches = Array.from({ length: 5 }, () => [
      { kind: 'tool_use', id: 'tu', name: 'search_listings', input: {} },
    ]);
    const events = await collect(new AssistantService(provider, toolRunner));
    expect(provider.requests).toHaveLength(3);
    expect(events.filter((e) => e.type === 'source_start')).toHaveLength(3);
    expect(events.at(-1)).toEqual({ type: 'done' });
  });

  it('sanitizes token text and emits a graceful error when the provider throws', async () => {
    const provider = new FakeProvider();
    provider.batches = [[{ kind: 'text', text: '<b>سلام</b>\u0000 دنیا' }]];
    const clean = await collect(new AssistantService(provider, toolRunner));
    expect(clean.find((e) => e.type === 'token')).toEqual({ type: 'token', text: 'سلام دنیا' });

    const failing = new FakeProvider();
    failing.shouldThrow = true;
    const events = await collect(new AssistantService(failing, toolRunner));
    expect(events.map((e) => e.type)).toEqual(['intent', 'error', 'done']);
    expect(events[1]).toMatchObject({ type: 'error', code: 'ai_unavailable' });
  });
});
