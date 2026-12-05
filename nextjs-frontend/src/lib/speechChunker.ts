'use client';

/**
 * Sentence-aware chunking for progressive Cilla Mini playback.
 *
 * Cilla needs a complete text unit per `stream()` call, so token-by-token
 * synthesis is impossible. This module finds the next *speakable* boundary in
 * an append-only SSE answer:
 *
 * - real sentence terminators (`. ! ? ؟ …`) followed by whitespace/end,
 * - paragraph newlines,
 * - a clause fallback when a single sentence grows beyond `maxChars`.
 *
 * It never splits decimals, URLs, Markdown links, code spans or common
 * abbreviations. A boundary at the very end of the received text is reported
 * as `provisional`: the caller waits a short settle window before speaking it,
 * so a stream that is still typing does not get cut mid-sentence.
 *
 * The helpers are pure so the boundary rules can be unit tested without React
 * or the browser speech APIs.
 */

const TERMINATORS = new Set(['.', '!', '?', '؟', '…']);
const CLAUSE_SEPARATORS = new Set(['،', ',', ';', '؛', ':', '\n']);
const PERSIAN_OR_DIGIT = /[\u0600-\u06FF0-9]/;
const LETTER_OR_DOT = /[\p{L}.]/u;

export const MIN_SPEECH_CHARS = 6;
export const MAX_SPEECH_CHARS = 220;

/** Common endings that must not be split as a sentence. */
const ABBREVIATIONS = new Set([
  'دکتر',
  'مهندس',
  'آقای',
  'خانم',
  'جناب',
  'سرکار',
  'پروفسور',
  'استاد',
  'مثلا',
  'یعنی',
  'حدود',
  'حدودا',
  'تقریبا',
  'mr',
  'mrs',
  'ms',
  'dr',
  'prof',
  'st',
  'vs',
  'etc',
  'e.g',
  'i.e',
  'no',
]);

interface TextRange {
  start: number;
  end: number;
}

/** Ranges whose contents must never be split for speech. */
function protectedRanges(text: string): TextRange[] {
  const ranges: TextRange[] = [];
  const push = (start: number | undefined, end: number): void => {
    if (start === undefined || end <= start) return;
    ranges.push({ start, end });
  };

  const collect = (pattern: RegExp): void => {
    pattern.lastIndex = 0;
    for (const match of text.matchAll(pattern)) {
      const start = match.index;
      if (start === undefined) continue;
      push(start, start + match[0].length);
    }
  };

  // Fenced code first; inline code, links and URLs may sit inside it.
  collect(/```[\s\S]*?(?:```|$)/g);
  collect(/~~~[\s\S]*?(?:~~~|$)/g);
  collect(/`[^`\n]*`/g);
  collect(/!?\[[^\]]*\]\([^)]*\)/g);
  collect(/!?\[[^\]]*\]\[[^\]]*\]/g);
  // Bare URLs: trailing sentence punctuation belongs to the sentence, not to
  // the URL, so a URL at the end of a sentence can still be a boundary.
  const urlPattern = /(?:https?:\/\/|ftp:\/\/|www\.)[^\s<>"'`]+/gi;
  for (const match of text.matchAll(urlPattern)) {
    const start = match.index;
    if (start === undefined) continue;
    const raw = match[0];
    const trimmed = raw.replace(/[.,;:!?،؛؟»«"'`]+$/u, '');
    if (trimmed) push(start, start + trimmed.length);
  }

  return ranges;
}

function isProtected(index: number, ranges: TextRange[]): boolean {
  return ranges.some((range) => index >= range.start && index < range.end);
}

/** Dot inside a decimal, an initial or a known abbreviation. */
function isDecimalOrAbbreviation(text: string, dot: number): boolean {
  const prev = text[dot - 1] ?? '';
  const next = text[dot + 1] ?? '';
  if (/\d/.test(prev) || /\d/.test(next)) return true;

  let start = dot - 1;
  while (start >= 0 && LETTER_OR_DOT.test(text[start] ?? '')) start -= 1;
  const token = text.slice(start + 1, dot).toLowerCase();
  if (!token) return false;
  if (ABBREVIATIONS.has(token)) return true;
  // Single Latin initial (J.) or dotted acronym (U.S.).
  if (/^[a-z]$/i.test(token)) return true;
  if (/^(?:[a-z]\.)+[a-z]$/i.test(token)) return true;
  return false;
}

function isSpeakable(segment: string, minChars: number): boolean {
  const trimmed = segment.trim();
  return trimmed.length >= minChars && PERSIAN_OR_DIGIT.test(trimmed);
}

export interface SpeechBoundary {
  /** Exclusive end offset in the source text. */
  end: number;
  /**
   * True when the boundary is only at the end of the currently received text.
   * Callers should wait a settle window (or finalisation) before speaking it.
   */
  provisional: boolean;
}

export interface FindSpeechBoundaryOptions {
  /** Treat a terminator at the very end of the text as usable now. */
  allowTrailing?: boolean;
  minChars?: number;
  maxChars?: number;
  /**
   * For an overlong open sentence, only cut at a clause separator. If no
   * suitable clause exists, wait for the sentence terminator instead of
   * cutting at arbitrary whitespace. Used for the very first TTS chunk.
   */
  requireClause?: boolean;
}

/**
 * Find the next speakable boundary at or after `from`.
 *
 * Returns `null` when no safe boundary exists yet. When `allowTrailing` is
 * false and the only boundary is at the end of the text, the returned boundary
 * has `provisional: true`; the caller must not speak it until the settle timer
 * fires or the stream finalises.
 */
export function findSpeechBoundary(
  text: string,
  from = 0,
  options: FindSpeechBoundaryOptions = {},
): SpeechBoundary | null {
  const {
    allowTrailing = false,
    minChars = MIN_SPEECH_CHARS,
    maxChars = MAX_SPEECH_CHARS,
    requireClause = false,
  } = options;
  const start = Math.max(0, from);
  if (start >= text.length) return null;

  const ranges = protectedRanges(text);

  for (let i = start; i < text.length; i += 1) {
    if (isProtected(i, ranges)) continue;
    const char = text[i]!;

    if (char === '\n') {
      if (isSpeakable(text.slice(start, i), minChars)) {
        return { end: i + 1, provisional: false };
      }
      continue;
    }

    if (!TERMINATORS.has(char)) continue;
    const next = text[i + 1];
    if (next !== undefined && !/\s/.test(next)) continue;
    if (char === '.' && isDecimalOrAbbreviation(text, i)) continue;
    if (!isSpeakable(text.slice(start, i + 1), minChars)) continue;

    const provisional = text.slice(i + 1).trim().length === 0;
    if (provisional && !allowTrailing) {
      return { end: i + 1, provisional: true };
    }
    return { end: i + 1, provisional };
  }

  // No sentence boundary: an overlong sentence gets a clause/whitespace cut so
  // speech can still start. This is deliberately a last resort.
  if (text.length - start > maxChars) {
    const limit = Math.min(text.length, start + maxChars);
    for (let i = limit; i > start + minChars; i -= 1) {
      if (isProtected(i, ranges)) continue;
      if (CLAUSE_SEPARATORS.has(text[i]!)) {
        return { end: i + 1, provisional: false };
      }
    }
    if (requireClause) return null;
    for (let i = limit; i > start + minChars; i -= 1) {
      if (isProtected(i, ranges)) continue;
      if (/\s/.test(text[i]!)) return { end: i + 1, provisional: false };
    }
  }

  return null;
}

/** The chunk between `from` and a boundary, trimmed for speech. */
export function speechChunk(text: string, from: number, boundary: SpeechBoundary): string {
  return text.slice(Math.max(0, from), boundary.end).trim();
}
