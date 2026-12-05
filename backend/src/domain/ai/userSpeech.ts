import type { AiAssistantInput } from './types.js';
import { normalizePersianNumbers } from './persianNumbers.js';
import {
  DOMAIN_TERMS,
  PROTECTED_WORDS,
  type DomainTermKind,
} from './userSpeechTerms.js';

/**
 * Repair layer between a browser speech transcript and the model.
 *
 * Two independent steps run here:
 * 1. `normalizeUserSpeech` canonicalises Persian letters, digits and spacing.
 *    It is safe for typed text as well.
 * 2. `correctDomainTerms` maps known car/city/part names that the recogniser
 *    misspelled. It runs only for voice turns, uses a curated vocabulary and
 *    refuses ambiguous edit-distance matches.
 *
 * Displayed chat history is never mutated; the prepared copy exists only for
 * the model, tools and deterministic filters.
 */

const DIACRITICS = /[\u064B-\u065F\u0670\u0640]/g;
/** Persian/Arabic letters (digits excluded) plus the zero-width non-joiner. */
const PERSIAN_WORD = /[\u0621-\u064A\u0671-\u06D5\u06E5-\u06FF\u200C]+/gu;
const LATIN_LETTER = /[A-Za-z]/;

const LEXICAL_FIXES: Readonly<Record<string, string>> = {
  تومن: 'تومان',
  ملیون: 'میلیون',
  ملیارد: 'میلیارد',
  پونصد: 'پانصد',
};

function toAsciiDigit(char: string): string {
  const code = char.charCodeAt(0);
  if (code >= 0x0660 && code <= 0x0669) return String(code - 0x0660);
  if (code >= 0x06f0 && code <= 0x06f9) return String(code - 0x06f0);
  return char;
}

/** Fold one word into a comparison key without changing the spoken text. */
function foldWord(word: string): string {
  return word
    .normalize('NFKC')
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ۀ/g, 'ه')
    .replace(DIACRITICS, '')
    .replace(/\u200C/g, '')
    .toLowerCase();
}

function replacePersianWords(
  text: string,
  replacer: (word: string, offset: number) => string,
): string {
  return text.replace(PERSIAN_WORD, (word, offset: number) => {
    // Never rewrite half of a mixed Latin/Persian identifier such as "پژو207a".
    if (
      LATIN_LETTER.test(text[offset - 1] ?? '') ||
      LATIN_LETTER.test(text[offset + word.length] ?? '')
    ) {
      return word;
    }
    return replacer(word, offset);
  });
}

/**
 * Canonicalise a user utterance without changing its meaning.
 *
 * - Arabic yeh/kaf and diacritics become standard Persian.
 * - Persian/Arabic digits become ASCII so numeric filters parse uniformly.
 * - Split verb prefixes such as «می خوام» are joined.
 * - Colloquial unit spellings used by STT are corrected for tools (`تومن`).
 */
export function normalizeUserSpeech(input: string): string {
  if (!input) return '';
  let text = input.normalize('NFKC');
  text = text.replace(/[يى]/g, 'ی').replace(/ك/g, 'ک');
  text = text.replace(/ة/g, 'ه').replace(/ۀ/g, 'ه');
  text = text.replace(DIACRITICS, '');
  text = text.replace(/[\u0660-\u0669\u06F0-\u06F9]/g, toAsciiDigit);
  // Arabic decimal separator «٫» → ASCII dot, so amount parsing stays numeric.
  text = text.replace(/\u066B/g, '.');
  // «می خوام» / «نمی تونم» are common browser-STT splits.
  text = text.replace(
    /(^|\s)(ن?می)\s+([\u0621-\u064A\u0671-\u06D5\u06E5-\u06FF])/gu,
    '$1$2$3',
  );
  text = replacePersianWords(text, (word) => LEXICAL_FIXES[word] ?? word);
  text = normalizePersianNumbers(text);
  text = text.replace(/\s+([،؛:!؟?.])/g, '$1');
  return text.replace(/\s+/g, ' ').trim();
}

export interface SpeechCorrection {
  from: string;
  to: string;
  kind: DomainTermKind;
}

export interface PreparedUserSpeech {
  text: string;
  corrections: SpeechCorrection[];
}

interface Candidate {
  key: string;
  canonical: string;
  kind: DomainTermKind;
  fuzzy: boolean;
}

function buildVocabulary(): {
  canonical: Set<string>;
  aliases: Map<string, Candidate>;
  fuzzy: Candidate[];
} {
  const canonical = new Set<string>();
  const aliases = new Map<string, Candidate>();
  const byKey = new Map<string, Candidate>();

  for (const term of DOMAIN_TERMS) {
    const canonicalKey = foldWord(term.canonical);
    canonical.add(canonicalKey);
    for (const form of [term.canonical, ...(term.aliases ?? [])]) {
      const key = foldWord(form);
      if (!key || byKey.has(key)) continue;
      byKey.set(key, {
        key,
        canonical: term.canonical,
        kind: term.kind,
        fuzzy: term.fuzzy !== false,
      });
      if (key !== canonicalKey) {
        aliases.set(key, {
          key,
          canonical: term.canonical,
          kind: term.kind,
          fuzzy: false,
        });
      }
    }
  }

  // Fuzzy matching is opt-out: proper nouns and machinery names are safe,
  // while common nouns and part names set `fuzzy: false` in the vocabulary.
  const fuzzy = [...byKey.values()].filter(
    (candidate) => candidate.fuzzy && candidate.key.length >= 4,
  );

  return { canonical, aliases, fuzzy };
}

const VOCABULARY = buildVocabulary();
const PROTECTED = new Set(PROTECTED_WORDS.map(foldWord));

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let previous = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j += 1) previous[j] = j;
  for (let i = 1; i <= a.length; i += 1) {
    const current = new Array<number>(b.length + 1);
    current[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      current[j] = Math.min(
        previous[j]! + 1,
        current[j - 1]! + 1,
        previous[j - 1]! + cost,
      );
    }
    previous = current;
  }
  return previous[b.length]!;
}

function bestFuzzyMatch(key: string): Candidate | null {
  let best: Candidate | null = null;
  let bestScore = 0;
  let secondScore = 0;

  for (const candidate of VOCABULARY.fuzzy) {
    if (Math.abs(candidate.key.length - key.length) > 2) continue;
    const distance = levenshtein(key, candidate.key);
    if (distance === 0) continue;
    const maxLength = Math.max(key.length, candidate.key.length);
    const score = 1 - distance / maxLength;
    const allowedDistance =
      (key.length >= 6 && distance <= 2) || (key.length >= 4 && distance <= 1);
    if (!allowedDistance || score < 0.78) continue;

    if (score > bestScore) {
      secondScore = bestScore;
      bestScore = score;
      best = candidate;
    } else if (score > secondScore) {
      secondScore = score;
    }
  }

  // Two equally good targets mean the transcript is ambiguous; leave it alone
  // and let the model ask a short clarifying question.
  if (!best || (secondScore > 0 && bestScore - secondScore < 0.06)) return null;
  return best;
}

/** Repair curated domain names without touching ordinary words. */
export function correctDomainTerms(input: string): PreparedUserSpeech {
  const normalized = normalizeUserSpeech(input);
  if (!normalized) return { text: '', corrections: [] };
  const corrections: SpeechCorrection[] = [];

  const text = replacePersianWords(normalized, (word) => {
    const key = foldWord(word);
    if (!key || VOCABULARY.canonical.has(key)) return word;
    if (PROTECTED.has(key)) return word;

    const alias = VOCABULARY.aliases.get(key);
    if (alias) {
      corrections.push({ from: word, to: alias.canonical, kind: alias.kind });
      return alias.canonical;
    }

    const fuzzy = bestFuzzyMatch(key);
    if (fuzzy) {
      corrections.push({ from: word, to: fuzzy.canonical, kind: fuzzy.kind });
      return fuzzy.canonical;
    }
    return word;
  });

  return { text, corrections };
}

/**
 * Prepare one user message for the model. Domain repair is limited to voice
 * turns; typed messages only receive safe character/digit normalisation.
 */
export function prepareUserMessage(
  input: string,
  options: { mode?: 'text' | 'voice' } = {},
): PreparedUserSpeech {
  if (options.mode !== 'voice') {
    return { text: normalizeUserSpeech(input), corrections: [] };
  }
  return correctDomainTerms(input);
}

export interface RepairedUserMessage {
  raw: string;
  text: string;
  corrections: SpeechCorrection[];
}

export interface PreparedAssistantRequest {
  input: AiAssistantInput;
  /** One entry per user message, in conversation order (dev trace only). */
  repairedMessages: RepairedUserMessage[];
}

/**
 * Copy the request with repaired user messages and return a report suitable
 * for opt-in debugging. Context, mode and every assistant message stay
 * untouched, so the caller's input is never mutated.
 */
export function prepareAssistantInputWithReport(
  input: AiAssistantInput,
): PreparedAssistantRequest {
  let changed = false;
  const repairedMessages: RepairedUserMessage[] = [];
  const messages = input.messages.map((message) => {
    if (message.role !== 'user') return message;
    const prepared = prepareUserMessage(message.content, { mode: input.mode });
    repairedMessages.push({
      raw: message.content,
      text: prepared.text,
      corrections: prepared.corrections,
    });
    if (prepared.text === message.content) return message;
    changed = true;
    return { ...message, content: prepared.text };
  });
  return {
    input: changed ? { ...input, messages } : input,
    repairedMessages,
  };
}

/** Copy the request with repaired user messages. */
export function prepareAssistantInput(
  input: AiAssistantInput,
): AiAssistantInput {
  return prepareAssistantInputWithReport(input).input;
}
