/**
 * Incremental Server-Sent Events decoder for provider streams.
 *
 * Network chunks never map one-to-one to SSE frames: a single read may hold
 * several frames, a frame may be split mid-line (even mid-UTF-8 character,
 * which is handled by the caller's streaming `TextDecoder`), and streams may
 * end without a trailing newline.
 *
 * Only `data:` fields are surfaced. Comments, `event:`, `id:` and `retry:` are
 * consumed internally, exactly like the browser-facing parser in the frontend.
 */
export class SseDataDecoder {
  private buffer = '';
  private dataLines: string[] = [];

  /** Feed decoded text; returns every payload that became complete. */
  push(chunk: string): string[] {
    if (!chunk) return [];
    this.buffer += chunk;
    const out: string[] = [];

    for (;;) {
      const lf = this.buffer.indexOf('\n');
      const cr = this.buffer.indexOf('\r');
      let boundary: number;
      let skip: number;

      if (lf === -1 && cr === -1) break;
      if (cr !== -1 && (lf === -1 || cr < lf)) {
        // A trailing CR may be the first half of a CRLF split across chunks.
        if (cr === this.buffer.length - 1) break;
        boundary = cr;
        skip = this.buffer[cr + 1] === '\n' ? 2 : 1;
      } else {
        boundary = lf;
        skip = 1;
      }

      const line = this.buffer.slice(0, boundary);
      this.buffer = this.buffer.slice(boundary + skip);
      this.consumeLine(line, out);
    }

    return out;
  }

  /** Emit a frame that ended at EOF without a blank line. */
  flush(): string[] {
    const out: string[] = [];
    if (this.buffer) {
      const line = this.buffer.endsWith('\r')
        ? this.buffer.slice(0, -1)
        : this.buffer;
      this.buffer = '';
      this.consumeLine(line, out);
    }
    this.dispatch(out);
    return out;
  }

  private consumeLine(line: string, out: string[]): void {
    if (line === '') {
      this.dispatch(out);
      return;
    }
    if (line.startsWith(':')) return; // comment / heartbeat

    const colon = line.indexOf(':');
    if (colon === -1) return;
    const field = line.slice(0, colon);
    if (field !== 'data') return;

    // SSE removes exactly one leading space after the colon.
    const raw = line.slice(colon + 1);
    this.dataLines.push(raw.startsWith(' ') ? raw.slice(1) : raw);
  }

  private dispatch(out: string[]): void {
    if (this.dataLines.length === 0) return;
    const payload = this.dataLines.join('\n');
    this.dataLines = [];
    if (payload.trim() !== '') out.push(payload);
  }
}
