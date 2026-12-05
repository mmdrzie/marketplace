import { describe, it, expect, vi } from 'vitest';
import { AnthropicProvider } from '../../src/domain/ai/provider/AnthropicProvider.js';
import { OpenAICompatibleProvider } from '../../src/domain/ai/provider/OpenAICompatibleProvider.js';
import { createAiProvider } from '../../src/domain/ai/provider/createProvider.js';
import {
  describeAiProvider,
  resolveAiProviderConfig,
} from '../../src/domain/ai/config.js';
import type { AiProviderRequest } from '../../src/domain/ai/types.js';

const encoder = new TextEncoder();

function request(): AiProviderRequest {
  return {
    system: 's',
    messages: [{ role: 'user', content: 'سلام' }],
    tools: [],
    signal: new AbortController().signal,
    maxTokens: 100,
  };
}

function streamResponse(body: string): Response {
  return new Response(
    new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode(body));
        controller.close();
      },
    }),
    { status: 200, headers: { 'content-type': 'text/event-stream' } },
  );
}

describe('resolveAiProviderConfig', () => {
  it('defaults to Anthropic and reads the legacy key', () => {
    const config = resolveAiProviderConfig({ ANTHROPIC_API_KEY: 'k', AI_MODEL: 'claude-x' });

    expect(config).toMatchObject({
      kind: 'anthropic',
      provider: 'anthropic',
      apiKey: 'k',
      baseUrl: 'https://api.anthropic.com/v1/messages',
      model: 'claude-x',
    });
  });

  it('prefers AI_API_KEY over ANTHROPIC_API_KEY in Anthropic mode', () => {
    const config = resolveAiProviderConfig({
      AI_API_KEY: 'new-key',
      ANTHROPIC_API_KEY: 'old-key',
      AI_MODEL: 'm',
    });

    expect(config.apiKey).toBe('new-key');
  });

  it('honors an explicit Anthropic base URL and normalizes trailing slashes', () => {
    const config = resolveAiProviderConfig({
      AI_PROVIDER: 'anthropic',
      AI_API_KEY: 'k',
      AI_BASE_URL: 'https://proxy.test/',
      AI_MODEL: 'm',
    });

    expect(config.baseUrl).toBe('https://proxy.test');
  });

  it('resolves the Kilo preset without exposing it as a special case', () => {
    const config = resolveAiProviderConfig({
      AI_PROVIDER: 'kilo',
      AI_API_KEY: 'k',
      AI_MODEL: 'anthropic/claude-sonnet-4',
    });

    expect(config).toEqual({
      kind: 'openai-compatible',
      provider: 'kilo',
      apiKey: 'k',
      baseUrl: 'https://ai-gateway.kilo.ai/api/v1',
      model: 'anthropic/claude-sonnet-4',
      timeoutMs: 45_000,
      maxTokens: 700,
    });
  });

  it.each([
    ['agnes', 'https://apihub.agnes-ai.com/v1'],
    ['openai', 'https://api.openai.com/v1'],
    ['groq', 'https://api.groq.com/openai/v1'],
    ['deepseek', 'https://api.deepseek.com'],
    ['openrouter', 'https://openrouter.ai/api/v1'],
    ['together', 'https://api.together.xyz/v1'],
    ['fireworks', 'https://api.fireworks.ai/inference/v1'],
    ['mistral', 'https://api.mistral.ai/v1'],
  ])('resolves the %s preset base URL', (provider, baseUrl) => {
    const config = resolveAiProviderConfig({ AI_PROVIDER: provider, AI_API_KEY: 'k', AI_MODEL: 'm' });
    expect(config.baseUrl).toBe(baseUrl);
  });

  it('lets AI_BASE_URL override a preset', () => {
    const config = resolveAiProviderConfig({
      AI_PROVIDER: 'groq',
      AI_API_KEY: 'k',
      AI_BASE_URL: 'https://proxy.test/openai/v1/',
      AI_MODEL: 'm',
    });

    expect(config.baseUrl).toBe('https://proxy.test/openai/v1');
  });

  it('requires AI_BASE_URL for the generic provider', () => {
    expect(() => resolveAiProviderConfig({ AI_PROVIDER: 'openai-compatible' }))
      .toThrow(/requires AI_BASE_URL/);
  });

  it('rejects a non-http base URL', () => {
    expect(() => resolveAiProviderConfig({
      AI_PROVIDER: 'openai-compatible',
      AI_BASE_URL: 'ftp://host/v1',
    })).toThrow(/absolute http\(s\) URL/);
  });

  it('rejects an unknown provider identifier', () => {
    expect(() => resolveAiProviderConfig({ AI_PROVIDER: 'not-a-provider' }))
      .toThrow(/unsupported AI_PROVIDER/);
  });

  it('rejects a missing model only when a key is configured', () => {
    expect(() => resolveAiProviderConfig({ AI_PROVIDER: 'kilo', AI_API_KEY: 'k' }))
      .toThrow(/AI_MODEL is required/);
    expect(resolveAiProviderConfig({ AI_PROVIDER: 'kilo' }).apiKey).toBe('');
  });

  it('clamps timeout and max tokens to safe bounds', () => {
    expect(resolveAiProviderConfig({ AI_TIMEOUT_MS: '1' }).timeoutMs).toBe(5_000);
    expect(resolveAiProviderConfig({ AI_TIMEOUT_MS: '999999' }).timeoutMs).toBe(180_000);
    expect(resolveAiProviderConfig({ AI_TIMEOUT_MS: 'abc' }).timeoutMs).toBe(45_000);
    expect(resolveAiProviderConfig({ AI_MAX_TOKENS: '0' }).maxTokens).toBe(1);
    expect(resolveAiProviderConfig({ AI_MAX_TOKENS: '99999' }).maxTokens).toBe(8_192);
  });
});

describe('createAiProvider', () => {
  it('builds the Anthropic provider from legacy configuration', () => {
    const provider = createAiProvider({ ANTHROPIC_API_KEY: 'k', AI_MODEL: 'claude-x' });

    expect(provider).toBeInstanceOf(AnthropicProvider);
    expect(provider.model).toBe('claude-x');
    expect(provider.isAvailable()).toBe(true);
  });

  it('builds an available Anthropic provider from AI_API_KEY', () => {
    const provider = createAiProvider({ AI_PROVIDER: 'anthropic', AI_API_KEY: 'k', AI_MODEL: 'm' });

    expect(provider).toBeInstanceOf(AnthropicProvider);
    expect(provider.isAvailable()).toBe(true);
  });

  it('builds the OpenAI-compatible provider for Kilo', () => {
    const provider = createAiProvider({
      AI_PROVIDER: 'kilo',
      AI_API_KEY: 'k',
      AI_MODEL: 'openai/gpt-5',
    });

    expect(provider).toBeInstanceOf(OpenAICompatibleProvider);
    expect(provider.model).toBe('openai/gpt-5');
  });

  it('targets the Kilo chat-completions endpoint from the preset', async () => {
    const fetchMock = vi.fn(async () => streamResponse('data: [DONE]\n\n'));
    const provider = createAiProvider({
      AI_PROVIDER: 'kilo',
      AI_API_KEY: 'k',
      AI_MODEL: 'm',
    });
    const openai = provider as OpenAICompatibleProvider;
    // Swap in the mock without changing production code: the adapter resolves
    // global fetch at call time.
    vi.stubGlobal('fetch', fetchMock);
    try {
      for await (const event of openai.stream(request())) {
        void event;
      }
    } finally {
      vi.unstubAllGlobals();
    }

    expect(fetchMock.mock.calls[0]?.[0]).toBe('https://ai-gateway.kilo.ai/api/v1/chat/completions');
  });

  it('targets the Agnes AI chat-completions endpoint from the preset', async () => {
    const fetchMock = vi.fn(async () => streamResponse('data: [DONE]\n\n'));
    const provider = createAiProvider({
      AI_PROVIDER: 'agnes',
      AI_API_KEY: 'k',
      AI_MODEL: 'agnes-2.5-flash',
    });
    expect(provider).toBeInstanceOf(OpenAICompatibleProvider);
    expect(provider.isAvailable()).toBe(true);
    vi.stubGlobal('fetch', fetchMock);
    try {
      for await (const event of provider.stream(request())) {
        void event;
      }
    } finally {
      vi.unstubAllGlobals();
    }

    expect(fetchMock.mock.calls[0]?.[0]).toBe('https://apihub.agnes-ai.com/v1/chat/completions');
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect(init.headers).toMatchObject({ authorization: 'Bearer k' });
    expect(JSON.parse(String(init.body))).toMatchObject({
      model: 'agnes-2.5-flash',
      stream: true,
      max_tokens: 100,
    });
  });

  it('reports Agnes unavailable without a key so the local assistant stays active', () => {
    const provider = createAiProvider({ AI_PROVIDER: 'agnes', AI_MODEL: 'agnes-2.5-flash' });

    expect(provider).toBeInstanceOf(OpenAICompatibleProvider);
    expect(provider.isAvailable()).toBe(false);
  });

  it('accepts a full chat-completions URL without appending the path twice', async () => {
    const fetchMock = vi.fn(async () => streamResponse('data: [DONE]\n\n'));
    const provider = createAiProvider({
      AI_PROVIDER: 'openai-compatible',
      AI_BASE_URL: 'https://proxy.test/v1/chat/completions',
      AI_API_KEY: 'k',
      AI_MODEL: 'm',
    });
    vi.stubGlobal('fetch', fetchMock);
    try {
      for await (const event of provider.stream(request())) {
        void event;
      }
    } finally {
      vi.unstubAllGlobals();
    }

    expect(fetchMock.mock.calls[0]?.[0]).toBe('https://proxy.test/v1/chat/completions');
  });

  it('reports unavailable (local fallback) when no key is configured', () => {
    const provider = createAiProvider({ AI_PROVIDER: 'kilo', AI_MODEL: 'm' });

    expect(provider).toBeInstanceOf(OpenAICompatibleProvider);
    expect(provider.isAvailable()).toBe(false);
  });

  it('allows a keyless loopback Ollama server', () => {
    const provider = createAiProvider({ AI_PROVIDER: 'ollama', AI_MODEL: 'llama3.2' });

    expect(provider).toBeInstanceOf(OpenAICompatibleProvider);
    expect(provider.isAvailable()).toBe(true);
  });

  it('fails fast for an unsupported provider', () => {
    expect(() => createAiProvider({ AI_PROVIDER: 'mystery', AI_API_KEY: 'k' }))
      .toThrow(/unsupported AI_PROVIDER/);
  });
});

describe('describeAiProvider', () => {
  it('never includes the API key', () => {
    const info = describeAiProvider({
      AI_PROVIDER: 'kilo',
      AI_API_KEY: 'super-secret-value',
      AI_MODEL: 'm',
    });

    expect(info).toMatchObject({
      provider: 'kilo',
      kind: 'openai-compatible',
      model: 'm',
      baseHost: 'ai-gateway.kilo.ai',
      configured: true,
    });
    expect(JSON.stringify(info)).not.toContain('super-secret-value');
  });

  it('reports the Agnes preset by host only', () => {
    const info = describeAiProvider({
      AI_PROVIDER: 'agnes',
      AI_API_KEY: 'super-secret-value',
      AI_MODEL: 'agnes-2.5-flash',
    });

    expect(info).toMatchObject({
      provider: 'agnes',
      kind: 'openai-compatible',
      model: 'agnes-2.5-flash',
      baseHost: 'apihub.agnes-ai.com',
      configured: true,
    });
    expect(JSON.stringify(info)).not.toContain('super-secret-value');
  });

  it('reports an invalid configuration without throwing', () => {
    const info = describeAiProvider({ AI_PROVIDER: 'mystery' });

    expect(info.kind).toBe('invalid');
    expect(info.error).toMatch(/unsupported AI_PROVIDER/);
    expect(info.configured).toBe(false);
  });
});
