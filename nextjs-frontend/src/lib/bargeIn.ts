'use client';

/**
 * Pure helpers for the barge-in decision.
 *
 * Energy (VAD) and `onspeechstart` are only *candidates*: neither can prove
 * that the microphone heard the user rather than the assistant's own speaker
 * output or a nearby conversation. A candidate is confirmed only when the
 * browser recogniser returns plausible words that do not resemble the text the
 * assistant is currently speaking.
 *
 * These helpers never touch audio, React state or the network.
 */

const DIACRITICS = /[\u064B-\u065F\u0670\u0640]/g;
const NON_WORD = /[^\p{L}\p{N}\s]/gu;

/** Normalise text for word/echo comparison without changing what is spoken. */
export function normalizeForMatch(text: string): string {
  return text
    .normalize('NFKC')
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(DIACRITICS, '')
    .replace(NON_WORD, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export interface WordEvidenceOptions {
  /** Minimum number of whitespace-separated tokens. Default: 1. */
  minWords?: number;
  /** Minimum number of letters/digits (spaces excluded). Default: 3. */
  minChars?: number;
}

/**
 * True when a transcript contains enough real word content to be treated as
 * user speech. Punctuation, noise markers and empty results are rejected.
 */
export function hasWordEvidence(
  transcript: string,
  options: WordEvidenceOptions = {},
): boolean {
  const { minWords = 1, minChars = 3 } = options;
  const normalized = normalizeForMatch(transcript);
  if (!normalized) return false;
  const words = normalized.split(' ').filter((word) => word.length > 0);
  const chars = normalized.replace(/\s/g, '').length;
  return words.length >= minWords && chars >= minChars;
}

/**
 * Fraction of the transcript's words that also occur in the recently spoken
 * assistant text. Used as a second layer on top of browser echo cancellation.
 */
export function echoOverlap(transcript: string, recentSpoken: string): number {
  const said = normalizeForMatch(transcript);
  const spoken = normalizeForMatch(recentSpoken);
  if (!said || !spoken) return 0;

  const saidWords = said.split(' ').filter(Boolean);
  const spokenWords = new Set(spoken.split(' ').filter(Boolean));
  if (saidWords.length === 0) return 0;

  let hits = 0;
  for (const word of saidWords) {
    if (spokenWords.has(word)) hits += 1;
  }
  return hits / saidWords.length;
}

/**
 * True when the transcript is an almost-exact replay of the assistant's recent
 * speech.
 *
 * This is deliberately conservative: it is used only to avoid interrupting on
 * the speaker's own echo. It must never be the sole reason a user's utterance
 * is discarded, because a legitimate question often reuses words from the
 * answer. Short phrases (fewer than three words) and phrases containing any new
 * word are therefore not treated as echo.
 */
export function isEchoLike(
  transcript: string,
  recentSpoken: string,
  threshold = 0.85,
): boolean {
  const said = normalizeForMatch(transcript);
  const spoken = normalizeForMatch(recentSpoken);
  if (!said || !spoken) return false;

  const words = said.split(' ').filter(Boolean);
  // A one- to three-word interruption is never rejected on similarity alone.
  if (words.length < 4) return false;

  // A long verbatim fragment of the spoken answer is echo.
  if (said.length >= 12 && spoken.includes(said)) return true;
  // Only a near-total overlap (almost no new words) counts as echo.
  return echoOverlap(said, spoken) >= threshold;
}

/**
 * True when a multi-word transcript is the assistant's own recent speech:
 * either a contiguous replay or a long phrase with almost no new words.
 * Used only to avoid a *words-only* interruption from short TTS echo; the
 * normal turn path never uses it.
 *
 * A short phrase that merely reuses the same words in a different order (for
 * example «قیمت چقدر» against «قیمت این آگهی چقدر است») is treated as a real
 * question so the user can interrupt.
 */
export function isExactEcho(transcript: string, recentSpoken: string): boolean {
  const said = normalizeForMatch(transcript);
  const spoken = normalizeForMatch(recentSpoken);
  if (!said || !spoken) return false;
  const words = said.split(' ').filter(Boolean);
  if (words.length < 2) return false;

  const spokenWords = spoken.split(' ').filter(Boolean);
  if (containsWordSequence(spokenWords, words)) return true;

  // Reordered or repeated recognition: only a long phrase with almost no new
  // words is safe to reject as echo.
  return words.length >= 4 && echoOverlap(said, spoken) >= 0.9;
}

/** True when `needle` occurs as consecutive tokens inside `haystack`. */
export function containsWordSequence(
  haystack: readonly string[],
  needle: readonly string[],
): boolean {
  if (needle.length === 0 || needle.length > haystack.length) return false;
  const last = haystack.length - needle.length;
  for (let start = 0; start <= last; start += 1) {
    let matches = true;
    for (let index = 0; index < needle.length; index += 1) {
      if (haystack[start + index] !== needle[index]) {
        matches = false;
        break;
      }
    }
    if (matches) return true;
  }
  return false;
}

export interface BargeInConfirmationInput {
  transcript: string;
  recentSpoken: string;
  /** A VAD/`onspeechstart` candidate is still inside its confirmation window. */
  candidateActive: boolean;
  /** Current clock in milliseconds (`performance.now()`). */
  now: number;
  /** Playback grace finished at this timestamp. */
  readyAt: number;
}

/**
 * Decide whether recognised text should interrupt playback. Requires both a
 * live candidate and word evidence that does not look like TTS echo.
 */
export function shouldConfirmBargeIn(input: BargeInConfirmationInput): boolean {
  if (!input.candidateActive) return false;
  if (input.now < input.readyAt) return false;
  if (!hasWordEvidence(input.transcript)) return false;
  if (isEchoLike(input.transcript, input.recentSpoken)) return false;
  return true;
}
