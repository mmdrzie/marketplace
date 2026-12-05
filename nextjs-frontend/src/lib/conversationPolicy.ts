'use client';

/**
 * Conversational policy helpers for endpointing, stop words, backchannels and
 * spoken-answer shaping. Pure functions only; no audio, React or network.
 */

import { containsWordSequence, normalizeForMatch } from './bargeIn';

const CONTINUATION_WORDS = new Set([
  'و',
  'که',
  'ولی',
  'اما',
  'بعد',
  'یعنی',
  'چون',
  'اگر',
  'تا',
  'با',
  'برای',
  'از',
  'به',
  'در',
  'را',
  'هم',
  'یا',
  'وقتی',
  'مثل',
  'مثلا',
  'بعدش',
  'سپس',
  'also',
  'and',
  'but',
  'because',
  'if',
  'then',
]);

const STOP_WORDS = new Set([
  'بس',
  'بسه',
  'کافیه',
  'کافی',
  'صبر',
  'صبرکن',
  'وایسا',
  'وای',
  'توقف',
  'قطع',
  'نه',
  'ولش',
  'ولم',
  'نگه',
  'نگهدار',
  'بذار',
  'بزار',
  'تمومش',
  'اجازه',
  'گوش',
  'هیس',
  'stop',
  'wait',
  'cancel',
]);

/** Multi-word cancel commands that may sit inside a slightly longer phrase. */
const STOP_PHRASES = [
  'صبر کن',
  'قطع کن',
  'قطعش کن',
  'نگه دار',
  'ولش کن',
  'ولم کن',
  'تمومش کن',
  'یه لحظه',
  'یک لحظه',
  'یه ثانیه',
  'یک ثانیه',
  'یه دقیقه',
  'یک دقیقه',
  'دیگه بسه',
  'بسه دیگه',
  'اجازه بده',
  'گوش کن',
  'بذار بگم',
  'بزار بگم',
] as const;

/** Pre-tokenised cancel phrases; matching respects word boundaries. */
const STOP_PHRASE_TOKENS = STOP_PHRASES.map((phrase) => phrase.split(' '));

const BACKCHANNEL_WORDS = new Set([
  'اره',
  'آره',
  'بله',
  'باشه',
  'اوهوم',
  'اوم',
  'درسته',
  'حتما',
  'دقیقا',
  'اوکی',
  'اها',
  'آها',
  'هوم',
  'هومم',
  'خب',
  'ok',
  'okay',
  'yes',
  'yeah',
]);

function words(text: string): string[] {
  const normalized = normalizeForMatch(text);
  return normalized ? normalized.split(' ').filter(Boolean) : [];
}

/** Persian/English phrase is a short stop/cancel command. */
export function isStopWord(text: string): boolean {
  const tokens = words(text);
  if (tokens.length === 0 || tokens.length > 6) return false;
  if (STOP_PHRASE_TOKENS.some((phrase) => containsWordSequence(tokens, phrase))) {
    return true;
  }
  // Single-token commands are limited to four words so "نه، این یکی رو
  // می‌خوام" stays a normal turn instead of cancelling the answer.
  if (tokens.length > 4) return false;
  return STOP_WORDS.has(tokens[0]!);
}

/** Short acknowledgement that should not interrupt the assistant. */
export function isBackchannel(text: string): boolean {
  const tokens = words(text);
  if (tokens.length === 0 || tokens.length > 2) return false;
  return BACKCHANNEL_WORDS.has(tokens[0]!);
}

export interface EndpointHint {
  /** True when the last token suggests the speaker is not finished. */
  continuation: boolean;
  /** Suggested extra wait after the acoustic/phrase endpoint. */
  extraMs: number;
  reason: 'terminator' | 'continuation' | 'comma' | 'default';
}

/**
 * Adjust the finalize grace without changing the acoustic VAD itself.
 * A sentence ending in a terminator can be committed sooner; a conjunction or
 * a trailing comma gets an extra continuation window.
 */
export function endpointHint(text: string): EndpointHint {
  const trimmed = text.trim();
  if (!trimmed) {
    return { continuation: false, extraMs: 0, reason: 'default' };
  }

  if (/[.!؟?…]$/u.test(trimmed)) {
    return { continuation: false, extraMs: -150, reason: 'terminator' };
  }
  if (/[،؛:]$/u.test(trimmed)) {
    return { continuation: true, extraMs: 400, reason: 'comma' };
  }

  const tokens = words(trimmed);
  const last = tokens[tokens.length - 1] ?? '';
  if (CONTINUATION_WORDS.has(last)) {
    return { continuation: true, extraMs: 450, reason: 'continuation' };
  }
  return { continuation: false, extraMs: 0, reason: 'default' };
}

/** Clamp the requested finalize delay to a conversational range. */
export function endpointDelayMs(text: string, baseDelayMs: number): number {
  const hint = endpointHint(text);
  return Math.max(350, Math.min(2000, baseDelayMs + hint.extraMs));
}

/**
 * Adaptive acoustic silence for the live VAD. Only used when the configured
 * silence is a real conversational value (tests often pass 0).
 */
export function adaptiveSilenceMs(text: string, baseMs: number): number {
  if (baseMs < 300) return baseMs;
  const hint = endpointHint(text);
  if (hint.continuation) return Math.min(1500, baseMs + 300);
  if (hint.reason === 'terminator') return Math.max(450, baseMs - 200);
  return baseMs;
}

const FENCED_CODE = /```[\s\S]*?(?:```|$)/g;
const TILDE_CODE = /~~~[\s\S]*?(?:~~~|$)/g;
const INLINE_CODE = /`[^`\n]*`/g;
const MARKDOWN_IMAGE = /!\[[^\]]*\]\([^)]*\)/g;
const MARKDOWN_LINK = /\[([^\]]*)\]\([^)]*\)/g;
const BARE_URL = /\b(?:https?:\/\/|ftp:\/\/|www\.)[^\s<>"'`]+/gi;
const MARKDOWN_DECORATION = /[*_~#>|]+/g;
const EMOJI =
  /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu;

/**
 * Shape assistant text for speech only. The displayed chat text and stored
 * message are never mutated. This removes content that reads badly aloud
 * (code, URLs, Markdown) while preserving the spoken information.
 */
export function toSpokenAnswer(text: string): string {
  let out = text.replace(/\r\n?/g, '\n');
  out = out.replace(FENCED_CODE, ' ').replace(TILDE_CODE, ' ');
  out = out.replace(INLINE_CODE, ' ');
  out = out.replace(MARKDOWN_IMAGE, ' ');
  out = out.replace(MARKDOWN_LINK, '$1');
  out = out.replace(BARE_URL, ' ');
  out = out.replace(/^[ \t]*[-*+]\s+/gm, '');
  out = out.replace(/^[ \t]*\d+[.)]\s+/gm, '');
  out = out.replace(MARKDOWN_DECORATION, ' ');
  out = out.replace(EMOJI, ' ');
  out = out.replace(/[ \t]+/g, ' ');
  out = out.replace(/\n{3,}/g, '\n\n');
  return out.trim();
}
