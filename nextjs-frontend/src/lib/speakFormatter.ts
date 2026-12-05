/**
 * Speak Formatter — deterministic Persian speech text for Cilla Mini.
 *
 * Pipeline:
 *   original assistant text
 *     -> Persian conversational normalization
 *     -> Latin/model token Persianization
 *     -> Cilla Mini pause formatting
 *     -> final punctuation normalization
 *     -> formatted speech text
 *
 * This module never mutates the assistant message and never calls a model,
 * network service or external API. The visible chat text, conversation history
 * and persisted storage must always keep the original string.
 */

import {
  applyCillaPauses,
  type CillaPauseMode,
} from './cillaPauses';
import { normalizePersianConversational } from './persianConversational';
import { latinForSpeech } from './latinSpeech';

export interface SpeakFormatterOptions {
  /**
   * Add the single final English period. Defaults to true for a complete
   * utterance. Streaming callers pass false for every piece except the last.
   */
  final?: boolean;
  /** Pause marker strength; defaults to the lighter comma. */
  pauseMode?: CillaPauseMode;
  /** Apply the extra colloquial rewrite before TTS. Defaults to true. */
  conversational?: boolean;
}

const HAS_SPOKEN_CONTENT = /[\p{L}\p{N}]/u;
const TRAILING_QUESTION_OR_EXCLAMATION = /[؟!]+$/u;
const TRAILING_NON_TERMINAL = /[،؛:]+$/u;
const TRAILING_DOTS = /[.…]+$/u;

/**
 * Ensure the complete speech text has a usable ending without flattening a
 * real question or exclamation.
 *
 * Cilla Mini uses punctuation for phrasing. Replacing a final «؟» with a
 * period makes every question sound like a statement, so question and
 * exclamation endings are preserved. Missing endings get one period; trailing
 * commas, duplicate dots and the old `.،` marker are normalised to a single
 * stop.
 */
export function normalizeFinalPunctuation(text: string): string {
  const trimmed = text.trim();
  if (!trimmed || !HAS_SPOKEN_CONTENT.test(trimmed)) return '';

  // A trailing comma/semicolon/colon is not a terminal; look past it.
  const base = trimmed.replace(TRAILING_NON_TERMINAL, '').trimEnd();

  // Keep question/exclamation intonation; collapse repeated marks only.
  if (TRAILING_QUESTION_OR_EXCLAMATION.test(base)) {
    return base.replace(/([؟!])[؟!]+$/u, '$1');
  }

  // Strip duplicate dots, then add exactly one final stop.
  const withoutDots = base.replace(TRAILING_DOTS, '').trimEnd();
  return withoutDots ? `${withoutDots}.` : '';
}

/**
 * Format assistant text for Cilla Mini only. The caller must keep the original
 * assistant string for the UI, history and storage.
 *
 * Formatting the output again is safe: word replacements are one-way, existing
 * pause markers are skipped, and the final stop is never duplicated.
 */
export function formatSpeechText(
  text: string,
  options: SpeakFormatterOptions = {},
): string {
  if (!text || !text.trim()) return '';
  const {
    final = true,
    pauseMode = 'off',
    conversational = true,
  } = options;
  const normalized = conversational
    ? normalizePersianConversational(text)
    : text.normalize('NFC');
  const spokenLatin = latinForSpeech(normalized);
  const paused = applyCillaPauses(spokenLatin, { mode: pauseMode });
  return final ? normalizeFinalPunctuation(paused) : paused.trim();
}
