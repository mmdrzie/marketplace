import type { AiProviderConfig } from '../config.js';
import { AiProviderError, providerErrorCode } from '../errors.js';
import type {
  AiProvider,
  AiProviderEvent,
  AiProviderRequest,
  AiToolDefinition,
  ProviderContentBlock,
  ProviderMessage,
} from '../types.js';
import { SseDataDecoder } from './sse.js';

interface OpenAiToolCall {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
}

interface OpenAiMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | null;
  tool_calls?: OpenAiToolCall[];
  tool_call_id?: string;
}

interface ToolCallAccumulator {
  id: string;
  name: string;
  args: string;
  sawAny: boolean;
}

function textFromContent(content: unknown): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  let text = '';
  for (const part of content) {
    if (part && typeof part === 'object' && typeof (part as { text?: unknown }).text === 'string') {
      text += (part as { text: string }).text;
    }
  }
  return text;
}

function textBlocks(blocks: ProviderContentBlock[]): string {
  return blocks
    .filter((block): block is Extract<ProviderContentBlock, { type: 'text' }> => block.type === 'text')
    .map((block) => block.text)
    .join('\n');
}

function toolUseBlocks(blocks: ProviderContentBlock[]): Extract<ProviderContentBlock, { type: 'tool_use' }>[] {
  return blocks.filter(
    (block): block is Extract<ProviderContentBlock, { type: 'tool_use' }> => block.type === 'tool_use',
  );
}

function toolResultBlocks(blocks: ProviderContentBlock[]): Extract<ProviderContentBlock, { type: 'tool_result' }>[] {
  return blocks.filter(
    (block): block is Extract<ProviderContentBlock, { type: 'tool_result' }> => block.type === 'tool_result',
  );
}

/**
 * Translate the internal (Anthropic-shaped) conversation into OpenAI Chat
 * Completions messages. Tool results become individual `tool` messages so the
 * `tool_call_id` association survives the round trip.
 */
export function toOpenAiMessages(system: string, messages: ProviderMessage[]): OpenAiMessage[] {
  const out: OpenAiMessage[] = [];
  if (system.trim()) out.push({ role: 'system', content: system });

  for (const message of messages) {
    if (typeof message.content === 'string') {
      out.push({ role: message.role, content: message.content });
      continue;
    }

    if (message.role === 'assistant') {
      const text = textBlocks(message.content);
      const toolCalls = toolUseBlocks(message.content).map((block) => ({
        id: block.id,
        type: 'function' as const,
        function: { name: block.name, arguments: JSON.stringify(block.input ?? {}) },
      }));
      const entry: OpenAiMessage = { role: 'assistant', content: text || null };
      if (toolCalls.length > 0) entry.tool_calls = toolCalls;
      out.push(entry);
      continue;
    }

    const text = textBlocks(message.content);
    if (text) out.push({ role: 'user', content: text });
    for (const result of toolResultBlocks(message.content)) {
      out.push({ role: 'tool', tool_call_id: result.tool_use_id, content: result.content });
    }
  }

  return out;
}

function toOpenAiTools(tools: AiToolDefinition[]): {
  type: 'function';
  function: { name: string; description: string; parameters: Record<string, unknown> };
}[] {
  return tools.map((tool) => ({
    type: 'function' as const,
    function: {
      name: tool.name,
      description: tool.description,
      parameters: tool.input_schema as unknown as Record<string, unknown>,
    },
  }));
}

/** Parse accumulated tool arguments; `null` means the payload is unusable. */
function parseToolArguments(raw: string): Record<string, unknown> | null {
  if (!raw.trim()) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}

function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError';
}

/** True for loopback hosts, where OpenAI-compatible servers run keyless. */
function isLocalBaseUrl(baseUrl: string): boolean {
  try {
    const host = new URL(baseUrl).hostname.toLowerCase();
    return host === 'localhost' || host === '127.0.0.1' || host === '0.0.0.0' || host === '::1' || host === '[::1]';
  } catch {
    return false;
  }
}

/**
 * OpenAI-compatible Chat Completions adapter.
 *
 * One adapter covers every vendor exposing `POST {base}/chat/completions`:
 * Kilo Gateway, OpenAI, DeepSeek, Groq, Together, Fireworks, OpenRouter,
 * Ollama, vLLM and compatible self-hosted servers. No SDK dependency: the
 * project keeps ownership of streaming, tool accumulation and error mapping.
 */
export class OpenAICompatibleProvider implements AiProvider {
  constructor(
    private readonly config: AiProviderConfig,
    private readonly fetchImpl?: typeof fetch,
  ) {}

  get model(): string {
    return this.config.model;
  }

  isAvailable(): boolean {
    // Local servers (Ollama, vLLM, LM Studio) accept requests without a key,
    // but a model id is always required to build a request.
    return Boolean(this.config.model) && (Boolean(this.config.apiKey) || isLocalBaseUrl(this.config.baseUrl));
  }

  private chatCompletionsUrl(): string {
    const base = this.config.baseUrl.replace(/\/+$/, '');
    if (/\/chat\/completions$/i.test(base)) return base;
    return `${base}/chat/completions`;
  }

  async *stream(request: AiProviderRequest): AsyncIterable<AiProviderEvent> {
    if (!this.config.apiKey && !isLocalBaseUrl(this.config.baseUrl)) {
      throw new AiProviderError('ai_auth', 'AI provider is not configured');
    }
    if (!this.config.model) {
      throw new AiProviderError('ai_bad_response', 'AI model is not configured');
    }

    const controller = new AbortController();
    let timedOut = false;
    const onAbort = () => controller.abort();
    if (request.signal.aborted) controller.abort();
    else request.signal.addEventListener('abort', onAbort, { once: true });

    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, this.config.timeoutMs);

    const doFetch = this.fetchImpl ?? fetch;

    try {
      let response: Response;
      try {
        response = await doFetch(this.chatCompletionsUrl(), {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            accept: 'text/event-stream',
            ...(this.config.apiKey ? { authorization: `Bearer ${this.config.apiKey}` } : {}),
          },
          body: JSON.stringify({
            model: this.config.model,
            messages: toOpenAiMessages(request.system, request.messages),
            max_tokens: request.maxTokens || this.config.maxTokens,
            stream: true,
            ...(request.tools.length > 0 ? { tools: toOpenAiTools(request.tools) } : {}),
          }),
          signal: controller.signal,
        });
      } catch (error) {
        throw this.transportError(error, timedOut);
      }

      if (!response.ok) {
        // Never read or forward the upstream body: it may contain prompt text.
        throw new AiProviderError(
          providerErrorCode(response.status),
          `AI provider HTTP ${response.status}`,
          response.status,
        );
      }

      const contentType = (response.headers.get('content-type') ?? '').toLowerCase();
      if (!contentType.includes('text/event-stream')) {
        yield* this.readJsonResponse(response, timedOut);
        return;
      }
      if (!response.body) {
        throw new AiProviderError('ai_bad_response', 'AI provider returned no response body');
      }

      yield* this.readEventStream(response.body, timedOut);
    } finally {
      clearTimeout(timer);
      request.signal.removeEventListener('abort', onAbort);
    }
  }

  private async *readJsonResponse(
    response: Response,
    timedOut: boolean,
  ): AsyncGenerator<AiProviderEvent> {
    let text: string;
    try {
      text = await response.text();
    } catch (error) {
      throw this.transportError(error, timedOut);
    }

    let payload: unknown;
    try {
      payload = JSON.parse(text);
    } catch {
      throw new AiProviderError('ai_bad_response', 'AI provider returned invalid JSON');
    }

    const message = (payload as { choices?: { message?: unknown }[] })?.choices?.[0]?.message;
    if (!message || typeof message !== 'object') {
      throw new AiProviderError('ai_bad_response', 'AI provider returned an unexpected payload');
    }

    const content = textFromContent((message as { content?: unknown }).content);
    if (content) yield { kind: 'text', text: content };

    const rawToolCalls = (message as { tool_calls?: unknown }).tool_calls;
    if (Array.isArray(rawToolCalls)) {
      for (let index = 0; index < rawToolCalls.length; index += 1) {
        const call = rawToolCalls[index] as {
          id?: unknown;
          function?: { name?: unknown; arguments?: unknown };
        };
        const name = typeof call?.function?.name === 'string' ? call.function.name : '';
        if (!name) continue;
        const rawArgs = typeof call.function?.arguments === 'string' ? call.function.arguments : '';
        const input = parseToolArguments(rawArgs);
        if (!input) {
          throw new AiProviderError('ai_bad_response', 'AI provider returned malformed tool arguments');
        }
        yield {
          kind: 'tool_use',
          id: typeof call.id === 'string' && call.id ? call.id : `call_${index}`,
          name,
          input,
        };
      }
    }

    yield { kind: 'done' };
  }

  private async *readEventStream(
    body: ReadableStream<Uint8Array>,
    timedOut: boolean,
  ): AsyncGenerator<AiProviderEvent> {
    const reader = body.getReader();
    const decoder = new TextDecoder('utf-8');
    const sse = new SseDataDecoder();
    const calls = new Map<number, ToolCallAccumulator>();
    let finishReason = '';
    let finished = false;

    const consume = (payload: string): AiProviderEvent[] => {
      if (payload.trim() === '[DONE]') {
        finished = true;
        return [];
      }
      const events: AiProviderEvent[] = [];
      const reason = this.handlePayload(payload, calls, events);
      if (reason) finishReason = reason;
      return events;
    };

    try {
      while (!finished) {
        let chunk: { done: boolean; value?: Uint8Array };
        try {
          chunk = await reader.read();
        } catch (error) {
          throw this.transportError(error, timedOut);
        }
        if (chunk.done) break;
        if (!chunk.value) continue;
        for (const event of sse.push(decoder.decode(chunk.value, { stream: true })).flatMap(consume)) {
          yield event;
        }
      }

      if (!finished) {
        // Flush the decoder first so a final chunk split mid-UTF-8 is not lost,
        // then emit a frame that ended at EOF without a trailing newline.
        for (const event of sse.push(decoder.decode()).flatMap(consume)) yield event;
        if (!finished) {
          for (const event of sse.flush().flatMap(consume)) yield event;
        }
      }
    } finally {
      try {
        await reader.cancel();
      } catch {
        // the stream may already be closed or aborted
      }
    }

    yield* this.finalizeToolCalls(calls, finishReason);
    yield { kind: 'done' };
  }

  /** Parse one SSE payload, push text events and accumulate tool calls. */
  private handlePayload(
    payload: string,
    calls: Map<number, ToolCallAccumulator>,
    events: AiProviderEvent[],
  ): string {
    let data: unknown;
    try {
      data = JSON.parse(payload);
    } catch {
      return ''; // keep-alive or non-JSON frame; ignore rather than fail the stream
    }
    if (!data || typeof data !== 'object' || Array.isArray(data)) return '';

    const record = data as {
      error?: unknown;
      choices?: unknown;
    };

    if (record.error) {
      throw new AiProviderError('ai_stream_interrupted', 'AI provider reported a stream error');
    }

    if (!Array.isArray(record.choices) || record.choices.length === 0) return '';
    const choice = record.choices[0] as {
      delta?: { content?: unknown; tool_calls?: unknown; reasoning_content?: unknown };
      finish_reason?: unknown;
    };

    const delta = choice?.delta;
    if (delta) {
      const text = textFromContent(delta.content);
      if (text) events.push({ kind: 'text', text });

      // `reasoning_content` / `reasoning` are intentionally discarded: chain of
      // thought is never shown or spoken, and never becomes the answer.
      if (Array.isArray(delta.tool_calls)) {
        for (const raw of delta.tool_calls) {
          if (!raw || typeof raw !== 'object') continue;
          const call = raw as {
            index?: unknown;
            id?: unknown;
            function?: { name?: unknown; arguments?: unknown };
          };
          const index = Number.isInteger(call.index) ? (call.index as number) : 0;
          let acc = calls.get(index);
          if (!acc) {
            acc = { id: '', name: '', args: '', sawAny: false };
            calls.set(index, acc);
          }
          acc.sawAny = true;
          if (typeof call.id === 'string' && call.id && !acc.id) acc.id = call.id;
          if (typeof call.function?.name === 'string' && call.function.name) {
            acc.name += call.function.name;
          }
          if (typeof call.function?.arguments === 'string') {
            acc.args += call.function.arguments;
          }
        }
      }
    }

    return typeof choice?.finish_reason === 'string' ? choice.finish_reason : '';
  }

  /**
   * Emit completed tool calls only. A call whose accumulated arguments are not
   * valid JSON, or that has no function name, is never executed: running a tool
   * with invented `{}` arguments would silently change the search.
   */
  private *finalizeToolCalls(
    calls: Map<number, ToolCallAccumulator>,
    finishReason: string,
  ): Generator<AiProviderEvent> {
    let emitted = 0;
    const ordered = [...calls.entries()].sort(([a], [b]) => a - b);

    for (const [index, acc] of ordered) {
      if (!acc.sawAny || !acc.name.trim()) continue;
      const input = parseToolArguments(acc.args);
      if (!input) continue;
      emitted += 1;
      yield {
        kind: 'tool_use',
        id: acc.id || `call_${index}`,
        name: acc.name.trim(),
        input,
      };
    }

    if (emitted === 0 && ordered.length > 0) {
      const detail = finishReason === 'length' ? ' (output truncated)' : '';
      throw new AiProviderError(
        'ai_bad_response',
        `AI provider returned an incomplete tool call${detail}`,
      );
    }
  }

  private transportError(error: unknown, timedOut: boolean): AiProviderError {
    if (error instanceof AiProviderError) return error;
    if (timedOut || isAbortError(error)) {
      return new AiProviderError(
        timedOut ? 'ai_timeout' : 'ai_stream_interrupted',
        timedOut ? 'AI provider timed out' : 'AI provider stream was aborted',
      );
    }
    if (error instanceof TypeError) {
      return new AiProviderError('ai_network', 'AI provider connection failed');
    }
    return new AiProviderError('ai_stream_interrupted', 'AI provider stream failed');
  }
}
