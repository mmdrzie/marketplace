'use client';

/**
 * Helpers for speaking an SSE answer incrementally.
 *
 * Only text ending in a real sentence terminator followed by whitespace is
 * considered stable. Incomplete tokens, decimals and abbreviations are never
 * handed to TTS. The helpers are pure so they can be unit tested.
 */

const TERMINATOR = /[.!.؟]/;
const PERSIAN_OR_DIGIT = /[\u0600-\u06FF0-9]/;

/** Smallest utterance worth speaking (avoids stray punctuation/abbreviations). */
const MIN_SENTENCE_LENGTH = 6;

/**
 * Find the end index (exclusive) of the next stable sentence start at `from`.
 * `atEnd` allows a terminator at the very end of a finalized response.
 */
export function nextStableSentenceEnd(text: string, from: number, atEnd = false): number | null {
  const start = Math.max(0, from);
  for (let i = start; i < text.length; i += 1) {
    if (!TERMINATOR.test(text[i])) continue;
    const next = text[i + 1];
    if (next !== undefined && !/\s/.test(next)) continue; // decimals, initials, URLs
    // A terminator at the end of the currently received text (optionally
    // followed only by whitespace) is not final until the stream is finalized:
    // the formatter must apply the single final period to the last piece only.
    if (!atEnd && !text.slice(i + 1).trim()) continue;
    const segment = text.slice(start, i + 1);
    if (segment.trim().length < MIN_SENTENCE_LENGTH) continue;
    if (!PERSIAN_OR_DIGIT.test(segment)) continue;
    if (next === undefined && !atEnd) continue;
    return i + 1;
  }
  return null;
}

/** Text not yet spoken, trimmed of surrounding whitespace. */
export function speechTail(text: string, from: number): string {
  return text.slice(Math.max(0, from)).trim();
}
