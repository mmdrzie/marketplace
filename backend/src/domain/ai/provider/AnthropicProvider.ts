import { resolveAiProviderConfig, AI_API_VERSION, type AiProviderConfig } from '../config.js';
import { AiProviderError, providerErrorCode, toAiErrorCode } from '../errors.js';
import type { AiProvider, AiProviderEvent, AiProviderRequest } from '../types.js';

interface ToolBlockState {
  type: string;
  id: string;
  name: string;
  json: string;
}

/**
 * Resolve the Messages endpoint from either a full endpoint URL (the legacy
 * `AI_API_URL` form) or an API root (`https://api.anthropic.com`).
 */
function messagesUrl(baseUrl: string): string {
  const url = baseUrl.replace(/\/+$/, '');
  if (/\/messages$/i.test(url)) return url;
  if (/\/v1$/i.test(url)) return `${url}/messages`;
  return `${url}/v1/messages`;
}

/**
 * Plain-fetch Anthropic streaming provider. No SDK dependency.
 * Only text deltas and tool_use blocks are surfaced; all other protocol
 * events are consumed internally. Network errors never include message text.
 */
export class AnthropicProvider implements AiProvider {
  private readonly config: AiProviderConfig;

  constructor(config: AiProviderConfig = resolveAiProviderConfig(), private readonly fetchImpl?: typeof fetch) {
    this.config = config;
  }

  get model(): string {
    return this.config.model;
  }

  isAvailable(): boolean {
    return Boolean(this.config.apiKey);
  }

  async *stream(request: AiProviderRequest): AsyncIterable<AiProviderEvent> {
    const apiKey = this.config.apiKey;
    if (!apiKey) throw new AiProviderError('ai_auth', 'AI provider is not configured');

    const controller = new AbortController();
    let timedOut = false;
    const onAbort = () => controller.abort();
    if (request.signal.aborted) controller.abort();
    else request.signal.addEventListener('abort', onAbort, { once: true });

    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, this.config.timeoutMs);

    // Resolve fetch at call time so tests can stub it without touching prod code.
    const doFetch = this.fetchImpl ?? fetch;

    try {
      let response: Response;
      try {
        response = await doFetch(messagesUrl(this.config.baseUrl), {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-api-key': apiKey,
            'anthropic-version': AI_API_VERSION,
          },
          body: JSON.stringify({
            model: this.config.model,
            max_tokens: request.maxTokens || this.config.maxTokens,
            // No system prompt configured: omit the field entirely instead of
            // sending an empty system block.
            ...(request.system.trim() ? { system: request.system } : {}),
            messages: request.messages,
            tools: request.tools,
            stream: true,
          }),
          signal: controller.signal,
        });
      } catch (error) {
        throw this.transportError(error, timedOut);
      }

      if (!response.ok) {
        // The upstream body is intentionally never read or forwarded.
        throw new AiProviderError(
          providerErrorCode(response.status),
          `AI provider HTTP ${response.status}`,
          response.status,
        );
      }
      if (!response.body) throw new AiProviderError('ai_bad_response', 'AI provider returned no stream');

      yield* this.readEventStream(response.body, timedOut);
    } finally {
      clearTimeout(timer);
      request.signal.removeEventListener('abort', onAbort);
    }
  }

  private async *readEventStream(
    body: ReadableStream<Uint8Array>,
    timedOut: boolean,
  ): AsyncGenerator<AiProviderEvent> {
    const reader = body.getReader();
    const decoder = new TextDecoder();
    const blocks: ToolBlockState[] = [];
    let buffer = '';
    let finished = false;

    const consumeLine = (line: string): AiProviderEvent[] => {
      const events: AiProviderEvent[] = [];
      if (!line.startsWith('data:')) return events;

      let payload: Record<string, unknown>;
      try {
        const parsed: unknown = JSON.parse(line.slice(5).trim());
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return events;
        payload = parsed as Record<string, unknown>;
      } catch {
        return events;
      }

      switch (payload.type) {
        case 'content_block_start': {
          const index = Number(payload.index ?? 0);
          const block = (payload.content_block ?? {}) as Record<string, unknown>;
          blocks[index] = {
            type: String(block.type ?? ''),
            id: String(block.id ?? ''),
            name: String(block.name ?? ''),
            json: typeof block.input === 'object' && block.input !== null ? JSON.stringify(block.input) : '',
          };
          break;
        }
        case 'content_block_delta': {
          const index = Number(payload.index ?? 0);
          const delta = (payload.delta ?? {}) as Record<string, unknown>;
          if (delta.type === 'text_delta' && typeof delta.text === 'string') {
            events.push({ kind: 'text', text: delta.text });
          } else if (delta.type === 'input_json_delta' && typeof delta.partial_json === 'string') {
            const block = blocks[index] ?? (blocks[index] = { type: 'tool_use', id: '', name: '', json: '' });
            block.json += delta.partial_json;
          }
          break;
        }
        case 'content_block_stop': {
          const block = blocks[Number(payload.index ?? 0)];
          if (block?.type === 'tool_use') {
            let input: Record<string, unknown> = {};
            try {
              const parsed = JSON.parse(block.json || '{}');
              if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                input = parsed as Record<string, unknown>;
              } else {
                throw new Error('not an object');
              }
            } catch {
              // Never execute a tool with invented arguments.
              throw new AiProviderError('ai_bad_response', 'AI provider returned malformed tool arguments');
            }
            events.push({ kind: 'tool_use', id: block.id, name: block.name, input });
          }
          break;
        }
        case 'message_stop':
          finished = true;
          events.push({ kind: 'done' });
          break;
        case 'error':
          // Do not echo provider error text: it may contain prompt content.
          throw new AiProviderError('ai_stream_interrupted', 'AI provider stream error');
        default:
          break;
      }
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

        buffer += decoder.decode(chunk.value, { stream: true });
        let newline = buffer.indexOf('\n');
        while (newline >= 0) {
          const line = buffer.slice(0, newline).replace(/\r$/, '').trimEnd();
          buffer = buffer.slice(newline + 1);
          newline = buffer.indexOf('\n');
          for (const event of consumeLine(line)) yield event;
          if (finished) break;
        }
      }

      // A stream may end without a trailing newline; still process the tail.
      if (!finished && buffer.trim()) {
        for (const event of consumeLine(buffer.trim())) yield event;
      }
    } finally {
      try {
        await reader.cancel();
      } catch {
        // the stream may already be closed or aborted
      }
    }

    if (!finished) yield { kind: 'done' };
  }

  private transportError(error: unknown, timedOut: boolean): AiProviderError {
    if (error instanceof AiProviderError) return error;
    if (timedOut) return new AiProviderError('ai_timeout', 'AI provider timed out');
    const code = toAiErrorCode(error);
    return new AiProviderError(code, 'AI provider stream failed');
  }
}
