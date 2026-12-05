/** Strip markup, control characters and delimiter breakouts from untrusted text. */
export function sanitizeText(input: unknown, maxChars = 2000): string {
  if (typeof input !== 'string') return '';
  return input
    .replace(/<[^>]*>/g, '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/<\/?TOOL_RESULT\b[^>]*>/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxChars);
}

/** Wrap tool output as explicitly untrusted data for the model prompt. */
export function wrapUntrusted(source: string, payload: unknown, maxChars: number): string {
  const json = sanitizeText(JSON.stringify(payload), maxChars);
  return `<TOOL_RESULT source="${sanitizeText(source, 40)}">\n${json}\n</TOOL_RESULT>`;
}

/**
 * Sanitize assistant-generated text while preserving paragraph line breaks.
 *
 * Unlike `sanitizeText`, this does not trim leading/trailing whitespace: a
 * provider delta such as " world" must keep its separating space. The Persian
 * quality pass trims the final response once the stream is complete.
 */
export function sanitizeAssistantText(input: unknown, maxChars = 4000): string {
  if (typeof input !== 'string') return '';
  return input
    .replace(/<[^>]*>/g, '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/<\/?TOOL_RESULT\b[^>]*>/gi, '')
    .replace(/\r\n?/g, '\n')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .slice(0, maxChars);
}

/** Persian/Arabic digits -> ASCII, so numeric filters can be parsed uniformly. */
export function normalizeDigits(input: string): string {
  return input.replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06F0));
}
