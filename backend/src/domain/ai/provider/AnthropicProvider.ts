import { AI_API_URL, AI_API_VERSION, aiApiKey, aiModel } from '../config.js';
import type { AiProvider, AiProviderEvent, AiProviderRequest } from '../types.js';

interface ToolBlockState {
  type: string;
  id: string;
  name: string;
  json: string;
}

/**
 * Plain-fetch Anthropic streaming provider. No SDK dependency.
 * Only text deltas and tool_use blocks are surfaced; all other protocol
 * events are consumed internally. Network errors never include message text.
 */
export class AnthropicProvider implements AiProvider {
  /** Read at call time so deployments can set AI_MODEL without rebuilding. */
  get model(): string {
    return aiModel();
  }

  constructor(private readonly fetchImpl?: typeof fetch) {}

  isAvailable(): boolean {
    return Boolean(aiApiKey());
  }

  async *stream(request: AiProviderRequest): AsyncIterable<AiProviderEvent> {
    const apiKey = aiApiKey();
    if (!apiKey) throw new Error('AI provider unavailable');

    // Resolve fetch at call time so tests can stub it without touching prod code.
    const doFetch = this.fetchImpl ?? fetch;
    const response = await doFetch(AI_API_URL, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': AI_API_VERSION,
      },
      body: JSON.stringify({
        model: aiModel(),
        max_tokens: request.maxTokens,
        system: request.system,
        messages: request.messages,
        tools: request.tools,
        stream: true,
      }),
      signal: request.signal,
    });

    if (!response.ok) throw new Error(`AI provider HTTP ${response.status}`);
    if (!response.body) throw new Error('AI provider returned no stream');

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    const blocks: ToolBlockState[] = [];
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let newline = buffer.indexOf('\n');
      while (newline >= 0) {
        const line = buffer.slice(0, newline).trim();
        buffer = buffer.slice(newline + 1);
        newline = buffer.indexOf('\n');
        if (!line.startsWith('data:')) continue;

        let payload: Record<string, any>;
        try {
          payload = JSON.parse(line.slice(5).trim());
        } catch {
          continue;
        }

        switch (payload.type) {
          case 'content_block_start': {
            const index = Number(payload.index ?? 0);
            const block = payload.content_block ?? {};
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
            const delta = payload.delta ?? {};
            if (delta.type === 'text_delta' && typeof delta.text === 'string') {
              yield { kind: 'text', text: delta.text };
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
                if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) input = parsed;
              } catch {
                input = {};
              }
              yield { kind: 'tool_use', id: block.id, name: block.name, input };
            }
            break;
          }
          case 'message_stop':
            yield { kind: 'done' };
            break;
          case 'error':
            // Do not echo provider error text: it may contain prompt content.
            throw new Error('AI provider stream error');
          default:
            break;
        }
      }
    }
  }
}
