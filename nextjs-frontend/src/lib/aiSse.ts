/**
 * Incremental Server-Sent Events parsing for the AI assistant stream.
 *
 * The backend emits plain SSE frames:
 *
 *   data: {"type":"token","text":"..."}\n\n
 *
 * Only `data:` fields are meaningful. Comments (`: ping`), `event:`, `id:` and
 * `retry:` fields are ignored, CRLF/CR line endings are normalised, and the
 * stream terminator `data: [DONE]` stops decoding.
 *
 * `decodeSseChunk` is a pure helper for a self-contained chunk. Use `SseDecoder`
 * when reading a real stream so that partial lines and multi-chunk frames are
 * carried over between `push()` calls; `readAiSseStream` wires that up for a
 * `ReadableStream<Uint8Array>`.
 */

import type { AiEvent, AiFilter, AiResultItem, AiSource } from '@/types/ai';

const AI_SOURCES: ReadonlySet<string> = new Set<AiSource>([
  'listings',
  'parts',
  'workshops',
  'tenders',
  'content',
]);

const AI_RESULT_TYPES: ReadonlySet<string> = new Set([
  'listing',
  'part',
  'workshop',
  'tender',
  'content',
]);

/** Extract and join the `data:` lines of a single SSE frame. */
function framePayload(frame: string): string | null {
  const lines: string[] = [];
  for (const line of frame.split('\n')) {
    if (line.startsWith(':')) continue; // heartbeat / comment
    if (!line.startsWith('data:')) continue; // event/id/retry fields
    // SSE removes exactly one leading space after the colon.
    const value = line.slice(5).replace(/^ /, '');
    lines.push(value);
  }
  return lines.length > 0 ? lines.join('\n') : null;
}

/** Stateful, incremental decoder for SSE text chunks. */
export class SseDecoder {
  private buffer = '';
  private finished = false;

  /** True once a `data: [DONE]` payload has been consumed. */
  get done(): boolean {
    return this.finished;
  }

  /** Feed a text chunk; returns every payload that became complete. */
  push(chunk: string): string[] {
    if (this.finished || !chunk) return [];
    // Normalise CRLF and lone CR so a split CRLF cannot break framing.
    this.buffer += chunk.replace(/\r\n?/g, '\n');

    const payloads: string[] = [];
    let boundary = this.buffer.indexOf('\n\n');
    while (boundary !== -1) {
      const frame = this.buffer.slice(0, boundary);
      this.buffer = this.buffer.slice(boundary + 2);
      const payload = framePayload(frame);
      if (payload !== null) {
        if (payload.trim() === '[DONE]') {
          this.finished = true;
          this.buffer = '';
          break;
        }
        payloads.push(payload);
      }
      boundary = this.buffer.indexOf('\n\n');
    }
    return payloads;
  }

  /** Emit a trailing frame that ended without a blank line (stream EOF). */
  flush(): string[] {
    if (this.finished) return [];
    const frame = this.buffer;
    this.buffer = '';
    if (!frame.trim()) return [];
    const payload = framePayload(frame);
    if (payload === null) return [];
    if (payload.trim() === '[DONE]') {
      this.finished = true;
      return [];
    }
    return [payload];
  }
}

/** Decode all complete `data:` payloads contained in one self-contained chunk. */
export function decodeSseChunk(chunk: string): string[] {
  return new SseDecoder().push(chunk);
}

function asSource(value: unknown): AiSource | null {
  return typeof value === 'string' && AI_SOURCES.has(value) ? (value as AiSource) : null;
}

function asCount(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function parseFilter(value: unknown): AiFilter | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const obj = value as Record<string, unknown>;
  const key = asString(obj.key);
  const label = asString(obj.label);
  const filterValue = asString(obj.value);
  if (key === undefined || label === undefined || filterValue === undefined) return null;
  return { key, label, value: filterValue };
}

function parseResultItem(value: unknown): AiResultItem | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const obj = value as Record<string, unknown>;
  const id = asString(obj.id);
  const type = asString(obj.type);
  const title = asString(obj.title);
  const url = asString(obj.url);
  const source = asSource(obj.source);
  if (
    id === undefined ||
    type === undefined ||
    !AI_RESULT_TYPES.has(type) ||
    title === undefined ||
    url === undefined ||
    source === null ||
    typeof obj.matchScore !== 'number' ||
    !Number.isFinite(obj.matchScore)
  ) {
    return null;
  }
  const item: AiResultItem = {
    id,
    type: type as AiResultItem['type'],
    title,
    url,
    matchScore: obj.matchScore,
    source,
  };
  const subtitle = asString(obj.subtitle);
  const price = asString(obj.price);
  const city = asString(obj.city);
  const imageUrl = asString(obj.imageUrl);
  if (subtitle !== undefined) item.subtitle = subtitle;
  if (price !== undefined) item.price = price;
  if (city !== undefined) item.city = city;
  if (imageUrl !== undefined) item.imageUrl = imageUrl;
  return item;
}

/**
 * Parse one `data:` payload into a known AI event.
 * Malformed JSON, unknown event types and invalid/unknown payload fields are
 * ignored (`null`) instead of being guessed or fabricated.
 */
export function parseAiEvent(payload: string): AiEvent | null {
  const raw = payload.trim();
  if (!raw || raw === '[DONE]' || raw.startsWith(':')) return null;

  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const obj = value as Record<string, unknown>;

  switch (obj.type) {
    case 'intent': {
      const filters = Array.isArray(obj.filters)
        ? obj.filters.map(parseFilter).filter((f): f is AiFilter => f !== null)
        : [];
      return { type: 'intent', filters };
    }
    case 'source_start': {
      const source = asSource(obj.source);
      return source === null ? null : { type: 'source_start', source };
    }
    case 'source_done': {
      const source = asSource(obj.source);
      return source === null
        ? null
        : { type: 'source_done', source, count: asCount(obj.count) };
    }
    case 'token':
      return typeof obj.text === 'string' ? { type: 'token', text: obj.text } : null;
    case 'results': {
      const items = Array.isArray(obj.items)
        ? obj.items.map(parseResultItem).filter((i): i is AiResultItem => i !== null)
        : [];
      return { type: 'results', items };
    }
    case 'done':
      return { type: 'done' };
    case 'error': {
      if (typeof obj.code !== 'string' || !obj.code) return null;
      const fallback = asString(obj.fallback);
      return {
        type: 'error',
        code: obj.code,
        ...(fallback !== undefined ? { fallback } : {}),
      };
    }
    default:
      return null;
  }
}

/** Consume a byte stream, invoking `onEvent` for every well-formed AI event. */
export async function readAiSseStream(
  stream: ReadableStream<Uint8Array>,
  onEvent: (event: AiEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  const reader = stream.getReader();
  const decoder = new TextDecoder('utf-8');
  const sse = new SseDecoder();

  const emit = (payload: string): void => {
    const event = parseAiEvent(payload);
    if (event) onEvent(event);
  };

  try {
    for (;;) {
      if (signal?.aborted || sse.done) break;
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        for (const payload of sse.push(decoder.decode(value, { stream: true }))) {
          emit(payload);
        }
      }
    }
    for (const payload of sse.flush()) emit(payload);
  } finally {
    try {
      if (signal?.aborted || sse.done) await reader.cancel();
    } catch {
      // stream may already be closed
    }
    try {
      reader.releaseLock();
    } catch {
      // lock may already be released
    }
  }
}
