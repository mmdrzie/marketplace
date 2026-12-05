import { describe, expect, it, vi } from 'vitest';
import { SseDecoder, decodeSseChunk, parseAiEvent, readAiSseStream } from './aiSse';
import type { AiEvent } from '@/types/ai';

function byteStream(parts: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const part of parts) controller.enqueue(encoder.encode(part));
      controller.close();
    },
  });
}

function frame(payload: string): string {
  return `data: ${payload}\n\n`;
}

describe('decodeSseChunk', () => {
  it('returns the payload of a complete data frame', () => {
    expect(decodeSseChunk(frame('{"type":"token","text":"سلام"}'))).toEqual([
      '{"type":"token","text":"سلام"}',
    ]);
  });

  it('returns multiple frames from one chunk in order', () => {
    const chunk = frame('{"type":"done"}') + frame('{"type":"source_start","source":"parts"}');
    expect(decodeSseChunk(chunk)).toEqual([
      '{"type":"done"}',
      '{"type":"source_start","source":"parts"}',
    ]);
  });

  it('strips a single optional space after the data colon', () => {
    expect(decodeSseChunk('data:{"type":"done"}\n\n')).toEqual(['{"type":"done"}']);
    expect(decodeSseChunk('data:   padded\n\n')).toEqual(['  padded']);
  });

  it('ignores comments, heartbeats and other SSE fields', () => {
    const chunk = ': ping\n\nevent: message\nid: 42\nretry: 1000\ndata: {"type":"done"}\n\n';
    expect(decodeSseChunk(chunk)).toEqual(['{"type":"done"}']);
  });

  it('joins multi-line data fields with a newline', () => {
    const chunk = 'data: {"type":"token",\ndata: "text":"x"}\n\n';
    expect(decodeSseChunk(chunk)).toEqual(['{"type":"token",\n"text":"x"}']);
  });

  it('normalises CRLF and lone CR line endings', () => {
    expect(decodeSseChunk('data: {"type":"done"}\r\n\r\n')).toEqual(['{"type":"done"}']);
    expect(decodeSseChunk('data: {"type":"done"}\r\r')).toEqual(['{"type":"done"}']);
  });

  it('does not return an incomplete trailing frame', () => {
    expect(decodeSseChunk(frame('{"type":"done"}') + 'data: {"type":"token"')).toEqual([
      '{"type":"done"}',
    ]);
    expect(decodeSseChunk('data: {"type":"done"}\n')).toEqual([]);
  });

  it('returns nothing for empty or frame-less chunks', () => {
    expect(decodeSseChunk('')).toEqual([]);
    expect(decodeSseChunk(': heartbeat\n\n')).toEqual([]);
  });

  it('treats [DONE] as a terminator (no payload emitted)', () => {
    const decoder = new SseDecoder();
    expect(decoder.push('data: [DONE]\n\n')).toEqual([]);
    expect(decoder.done).toBe(true);
    expect(decoder.push(frame('{"type":"token","text":"late"}'))).toEqual([]);
  });
});

describe('SseDecoder (incremental buffering)', () => {
  it('reassembles a frame split across many chunks', () => {
    const decoder = new SseDecoder();
    const payload = '{"type":"token","text":"سلام دنیا"}';
    expect(decoder.push('dat')).toEqual([]);
    expect(decoder.push('a: {"type":"to')).toEqual([]);
    expect(decoder.push('ken","text":"سلام دنیا"}\n')).toEqual([]);
    expect(decoder.push('\n')).toEqual([payload]);
  });

  it('handles a CRLF pair split between chunks', () => {
    const decoder = new SseDecoder();
    expect(decoder.push('data: {"type":"done"}\r')).toEqual([]);
    expect(decoder.push('\n\r\n')).toEqual(['{"type":"done"}']);
  });

  it('keeps extra frames after the first one buffered', () => {
    const decoder = new SseDecoder();
    expect(decoder.push('data: {"type":"done"}\n\ndata: {"type":"token","text":"a"}')).toEqual([
      '{"type":"done"}',
    ]);
    expect(decoder.push('\n\n')).toEqual(['{"type":"token","text":"a"}']);
  });

  it('flushes a trailing frame at stream end', () => {
    const decoder = new SseDecoder();
    decoder.push('data: {"type":"token","text":"x"}\n');
    expect(decoder.flush()).toEqual(['{"type":"token","text":"x"}']);
    expect(decoder.flush()).toEqual([]);
  });

  it('does not flush an incomplete or [DONE] frame', () => {
    const a = new SseDecoder();
    a.push('data: {"type":"token"');
    expect(a.flush()).toEqual(['{"type":"token"']); // malformed JSON is filtered by parseAiEvent
    const b = new SseDecoder();
    b.push('data: [DONE]');
    expect(b.flush()).toEqual([]);
    expect(b.done).toBe(true);
  });
});

describe('parseAiEvent', () => {
  it('parses an intent event and drops malformed filters', () => {
    expect(
      parseAiEvent(
        JSON.stringify({
          type: 'intent',
          filters: [
            { key: 'city', label: 'شهر', value: 'تهران' },
            { key: 'bad' },
            null,
          ],
        }),
      ),
    ).toEqual({ type: 'intent', filters: [{ key: 'city', label: 'شهر', value: 'تهران' }] });
  });

  it('parses source_start only for known sources', () => {
    expect(parseAiEvent('{"type":"source_start","source":"listings"}')).toEqual({
      type: 'source_start',
      source: 'listings',
    });
    expect(parseAiEvent('{"type":"source_start","source":"unknown"}')).toBeNull();
  });

  it('parses source_done and clamps invalid counts', () => {
    expect(parseAiEvent('{"type":"source_done","source":"parts","count":3.9}')).toEqual({
      type: 'source_done',
      source: 'parts',
      count: 3,
    });
    expect(parseAiEvent('{"type":"source_done","source":"parts","count":"3"}')).toEqual({
      type: 'source_done',
      source: 'parts',
      count: 0,
    });
    expect(parseAiEvent('{"type":"source_done","source":"parts"}')).toEqual({
      type: 'source_done',
      source: 'parts',
      count: 0,
    });
  });

  it('parses token, done and error events', () => {
    expect(parseAiEvent('{"type":"token","text":"یک"}')).toEqual({
      type: 'token',
      text: 'یک',
    });
    expect(parseAiEvent('{"type":"done"}')).toEqual({ type: 'done' });
    expect(parseAiEvent('{"type":"error","code":"RATE_LIMIT"}')).toEqual({
      type: 'error',
      code: 'RATE_LIMIT',
    });
    expect(
      parseAiEvent('{"type":"error","code":"EMPTY","fallback":"جستجوی معمولی"}'),
    ).toEqual({ type: 'error', code: 'EMPTY', fallback: 'جستجوی معمولی' });
    // The backend contract uses `type`; the legacy `event` key must not be
    // mistaken for an error (nor for a successful answer).
    expect(parseAiEvent('{"event":"error","code":"RATE_LIMIT"}')).toBeNull();
  });

  it('parses result items and drops invalid ones', () => {
    const valid = {
      id: '1',
      type: 'listing',
      title: ' Self ',
      url: '/listings/1',
      imageUrl: '/img.jpg',
      matchScore: 0.9,
      source: 'listings',
    };
    const event = parseAiEvent(
      JSON.stringify({
        type: 'results',
        items: [valid, { id: '2', type: 'nope', title: 'bad' }, 'garbage'],
      }),
    );
    expect(event).toEqual({
      type: 'results',
      items: [{ ...valid, title: ' Self ' }],
    });
  });

  it('keeps optional result fields only when they are strings', () => {
    const event = parseAiEvent(
      JSON.stringify({
        type: 'results',
        items: [
          {
            id: '1',
            type: 'part',
            title: 'لنت',
            subtitle: 123,
            price: '۲۰۰ هزار',
            city: 'اصفهان',
            url: '/parts/1',
            matchScore: 0.5,
            source: 'parts',
          },
        ],
      }),
    );
    expect(event).toEqual({
      type: 'results',
      items: [
        {
          id: '1',
          type: 'part',
          title: 'لنت',
          price: '۲۰۰ هزار',
          city: 'اصفهان',
          url: '/parts/1',
          matchScore: 0.5,
          source: 'parts',
        },
      ],
    });
  });

  it('ignores malformed JSON, DONE, comments and unknown or invalid events', () => {
    expect(parseAiEvent('{oops')).toBeNull();
    expect(parseAiEvent('')).toBeNull();
    expect(parseAiEvent('[DONE]')).toBeNull();
    expect(parseAiEvent(': heartbeat')).toBeNull();
    expect(parseAiEvent('"a string"')).toBeNull();
    expect(parseAiEvent('[]')).toBeNull();
    expect(parseAiEvent('{"type":"surprise"}')).toBeNull();
    expect(parseAiEvent('{"type":"token","text":5}')).toBeNull();
    expect(parseAiEvent('{"type":"error","code":123}')).toBeNull();
    expect(parseAiEvent('{"type":"results","items":"no"}')).toEqual({
      type: 'results',
      items: [],
    });
  });
});

describe('readAiSseStream', () => {
  it('emits events across split byte chunks and stops at DONE', async () => {
    const events: AiEvent[] = [];
    await readAiSseStream(
      byteStream([
        'data: {"type":"intent","filters":[]}\n\ndata: {"type":"source_start","s',
        'ource":"workshops"}\n\ndata: {"type":"token","text":"س"}\n\n',
        'data: [DONE]\n\ndata: {"type":"token","text":"ignored"}\n\n',
      ]),
      (event) => events.push(event),
    );
    expect(events).toEqual([
      { type: 'intent', filters: [] },
      { type: 'source_start', source: 'workshops' },
      { type: 'token', text: 'س' },
    ]);
  });

  it('emits a final frame that lacked the blank line', async () => {
    const events: AiEvent[] = [];
    await readAiSseStream(
      byteStream(['data: {"type":"token","text":"last"}']),
      (event) => events.push(event),
    );
    expect(events).toEqual([{ type: 'token', text: 'last' }]);
  });

  it('ignores malformed payloads without throwing', async () => {
    const events: AiEvent[] = [];
    await readAiSseStream(
      byteStream(['data: not-json\n\ndata: {"type":"done"}\n\n']),
      (event) => events.push(event),
    );
    expect(events).toEqual([{ type: 'done' }]);
  });

  it('does not read when the signal is already aborted', async () => {
    const onEvent = vi.fn();
    const cancel = vi.fn();
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(frame('{"type":"done"}')));
      },
      cancel,
    });
    const signal = AbortSignal.abort();
    await readAiSseStream(stream, onEvent, signal);
    expect(onEvent).not.toHaveBeenCalled();
    expect(cancel).toHaveBeenCalled();
  });
});
