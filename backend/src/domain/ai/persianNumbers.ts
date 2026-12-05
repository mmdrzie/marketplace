/**
 * Convert Persian number words into ASCII digits when they belong to a
 * measurable phrase (`پانصد میلیون`, `دو میلیارد`, `پنجاه درصد`).
 *
 * The conversion is deliberately context-bound: a number word group is
 * rewritten only when the next word is a scale or unit. That keeps ordinary
 * sentences such as «دو تا ماشین» or «دو سه میلیون» untouched. Number groups
 * must be additive (hundreds, then tens, then ones); ambiguous adjacent values
 * are left as written.
 */

const PERSIAN_TOKEN = /[\u0621-\u064A\u0671-\u06D5\u06E5-\u06FF\u200C]+/gu;

const NUMBER_WORDS: Readonly<Record<string, number>> = {
  صفر: 0,
  یک: 1,
  یه: 1,
  دو: 2,
  سه: 3,
  چهار: 4,
  پنج: 5,
  شش: 6,
  شیش: 6,
  هفت: 7,
  هشت: 8,
  نه: 9,
  ده: 10,
  یازده: 11,
  دوازده: 12,
  سیزده: 13,
  چهارده: 14,
  پانزده: 15,
  پونزده: 15,
  شانزده: 16,
  شونزده: 16,
  هفده: 17,
  هجده: 18,
  نوزده: 19,
  بیست: 20,
  سی: 30,
  چهل: 40,
  پنجاه: 50,
  شصت: 60,
  هفتاد: 70,
  هشتاد: 80,
  نود: 90,
  صد: 100,
  یکصد: 100,
  دویست: 200,
  سیصد: 300,
  چهارصد: 400,
  پانصد: 500,
  پونصد: 500,
  ششصد: 600,
  شیشصد: 600,
  هفتصد: 700,
  هشتصد: 800,
  نهصد: 900,
};

/** Words that make a preceding number group measurable. */
const SCALES = new Set([
  'هزار',
  'میلیون',
  'ملیون',
  'میلیارد',
  'ملیارد',
  'تومان',
  'تومن',
  'ریال',
  'درصد',
  'کیلو',
  'کیلومتر',
  'سیسی',
]);

const CONNECTOR = 'و';

interface Token {
  word: string;
  start: number;
  end: number;
}

interface Replacement {
  start: number;
  end: number;
  value: string;
}

/** Strictly decreasing additive sequence: 100 + 50 + 5, never 2 + 100. */
function parseNumberWords(words: readonly string[]): number | null {
  let total = 0;
  let previous = Number.POSITIVE_INFINITY;
  let sawNumber = false;

  for (const word of words) {
    if (word === CONNECTOR) continue;
    const value = NUMBER_WORDS[word];
    if (value === undefined) return null;
    if (value >= previous) return null;
    total += value;
    previous = value;
    sawNumber = true;
  }

  return sawNumber ? total : null;
}

function tokenize(text: string): Token[] {
  const tokens: Token[] = [];
  for (const match of text.matchAll(PERSIAN_TOKEN)) {
    const word = match[0];
    const start = match.index ?? 0;
    tokens.push({ word, start, end: start + word.length });
  }
  return tokens;
}

/** Convert measurable Persian number words to digits, leaving all else alone. */
export function normalizePersianNumbers(text: string): string {
  if (!text) return '';
  const tokens = tokenize(text);
  const replacements: Replacement[] = [];

  let groupStart = -1;
  let groupEnd = -1;
  let groupWords: string[] = [];
  let previousEnd = 0;

  const resetGroup = () => {
    groupStart = -1;
    groupEnd = -1;
    groupWords = [];
  };

  for (const token of tokens) {
    // Punctuation between number words breaks the phrase: «نه، میلیون» is a
    // negation, not the number nine million.
    const gap = text.slice(previousEnd, token.start);
    if (/[،؛,.!؟]/.test(gap)) resetGroup();
    previousEnd = token.end;

    if (token.word === CONNECTOR) {
      if (groupWords.length > 0) {
        // Keep the conjunction inside the replaced span so «صد و پنجاه»
        // becomes one number.
        groupWords.push(CONNECTOR);
        groupEnd = token.end;
      }
      continue;
    }

    if (NUMBER_WORDS[token.word] !== undefined) {
      if (groupWords.length === 0) groupStart = token.start;
      groupWords.push(token.word);
      groupEnd = token.end;
      continue;
    }

    if (SCALES.has(token.word)) {
      if (groupWords.length > 0) {
        const value = parseNumberWords(groupWords);
        if (value !== null) {
          replacements.push({
            start: groupStart,
            end: groupEnd,
            value: String(value),
          });
        }
      }
      resetGroup();
      continue;
    }

    // Any other word ends the candidate group.
    resetGroup();
  }

  if (replacements.length === 0) return text;

  let result = text;
  for (const replacement of replacements.sort((a, b) => b.start - a.start)) {
    result =
      result.slice(0, replacement.start) +
      replacement.value +
      result.slice(replacement.end);
  }
  return result;
}
