/**
 * Conservative Persian conversational normalizer for spoken assistant text.
 *
 * This module only rewrites exact words and a small set of fixed phrases. It
 * never applies broad suffix replacements (for example, every word ending in
 * «م» or every «را»). Anything uncertain is left unchanged so proper names,
 * technical terms and meaning survive intact.
 *
 * URLs, fenced code, inline code and Latin text are protected from every rule.
 */

/** Segments that must be copied byte-for-byte into the spoken text. */
const PROTECTED_SEGMENT =
  /(```[\s\S]*?```|`[^`\n]*`|https?:\/\/[^\s]+|www\.[^\s]+)/g;

/** Arabic-script letters plus the Persian zero-width non-joiner. */
const PERSIAN_WORD = /[\p{Script=Arabic}\u200c]+/gu;

const LEFT_BOUNDARY = '(?<![\\p{L}\\p{N}\\u200c])';
const RIGHT_BOUNDARY = '(?![\\p{L}\\p{N}\\u200c])';

function phrasePattern(source: string): RegExp {
  return new RegExp(`${LEFT_BOUNDARY}${source}${RIGHT_BOUNDARY}`, 'gu');
}

const WORD_CHAR = /[\p{L}\p{N}\u200c]/u;

function isWordChar(char: string | undefined): boolean {
  return char !== undefined && WORD_CHAR.test(char);
}

function isPersianWord(token: string): boolean {
  return /\p{L}/u.test(token) && !/\p{Nd}/u.test(token);
}

function transformUnprotected(
  text: string,
  transform: (segment: string) => string,
): string {
  return text
    .split(PROTECTED_SEGMENT)
    .map((part, index) => (index % 2 === 1 ? part : transform(part)))
    .join('');
}

/**
 * Fixed multi-word phrases. They are intentionally exact and small: a phrase
 * is only changed when the whole phrase appears as separate words.
 */
const PHRASE_REPLACEMENTS: readonly { pattern: RegExp; replacement: string }[] = [
  { pattern: phrasePattern('در\\s+صورتی\\s+که'), replacement: 'اگه' },
  { pattern: phrasePattern('انجام\\s+دهیم'), replacement: 'انجام بدیم' },
  { pattern: phrasePattern('انجام\\s+دهید'), replacement: 'انجام بدید' },
  { pattern: phrasePattern('اجازه\\s+دهید'), replacement: 'بذار' },
  { pattern: phrasePattern('به\\s+شما'), replacement: 'بهتون' },
  { pattern: phrasePattern('به\\s+من'), replacement: 'بهم' },
  { pattern: phrasePattern('به\\s+تو'), replacement: 'بهت' },
  { pattern: phrasePattern('به\\s+او'), replacement: 'بهش' },
  { pattern: phrasePattern('به\\s+ما'), replacement: 'بهمون' },
  { pattern: phrasePattern('به\\s+آن‌ها'), replacement: 'بهشون' },
  { pattern: phrasePattern('به\\s+آنها'), replacement: 'بهشون' },
  { pattern: phrasePattern('آن\\s+را'), replacement: 'اونو' },
  { pattern: phrasePattern('این\\s+را'), replacement: 'اینو' },
  { pattern: phrasePattern('موضوع\\s+را'), replacement: 'موضوع رو' },
  { pattern: phrasePattern('نتیجه\\s+را'), replacement: 'نتیجه رو' },
  { pattern: phrasePattern('چه\\s+چیزی'), replacement: 'چی' },
  { pattern: phrasePattern('خواهد\\s+شد'), replacement: 'می‌شه' },
  { pattern: phrasePattern('خواهیم\\s+شد'), replacement: 'می‌شیم' },
  { pattern: phrasePattern('خواهند\\s+شد'), replacement: 'می‌شن' },
  { pattern: phrasePattern('شده\\s+است'), replacement: 'شده' },
  { pattern: phrasePattern('برای\\s+اینکه'), replacement: 'واسه اینکه' },
  { pattern: phrasePattern('برای\\s+مثال'), replacement: 'مثلاً' },
  { pattern: phrasePattern('برای\\s+همین'), replacement: 'واسه همین' },
  { pattern: phrasePattern('برای\\s+من'), replacement: 'واسه من' },
  { pattern: phrasePattern('برای\\s+تو'), replacement: 'واسه تو' },
  { pattern: phrasePattern('برای\\s+شما'), replacement: 'واسه شما' },
  { pattern: phrasePattern('برای\\s+ما'), replacement: 'واسه ما' },
];

/**
 * Exact word replacements. Only words whose conversational form is
 * unambiguous are listed. In particular there is no global «است» → «هست»,
 * «را» → «رو», or final-«ه» rule.
 */
const WORD_REPLACEMENTS: Readonly<Record<string, string>> = {
  بدهیم: 'بدیم',
  بدهید: 'بدید',
  'داده‌ایم': 'دادیم',
  'می‌خواهم': 'می‌خوام',
  'نمی‌خواهم': 'نمی‌خوام',
  'می‌خواهیم': 'می‌خوایم',
  'نمی‌خواهیم': 'نمی‌خوایم',
  'می‌خواهی': 'می‌خوای',
  'می‌خواهد': 'می‌خواد',
  'می‌خواهید': 'می‌خواید',
  'می‌خواهند': 'می‌خوان',
  'می‌توانم': 'می‌تونم',
  'نمی‌توانم': 'نمی‌تونم',
  'می‌توانیم': 'می‌تونیم',
  'نمی‌توانیم': 'نمی‌تونیم',
  'می‌توانید': 'می‌تونید',
  'نمی‌توانید': 'نمی‌تونید',
  'می‌تواند': 'می‌تونه',
  'نمی‌تواند': 'نمی‌تونه',
  'می‌توانند': 'می‌تونن',
  'نمی‌توانند': 'نمی‌تونن',
  'می‌باشد': 'هست',
  'نمی‌باشد': 'نیست',
  'می‌باشند': 'هستن',
  'نمی‌باشند': 'نیستن',
  'می‌باشیم': 'هستیم',
  'می‌باشید': 'هستید',
  'می‌شود': 'می‌شه',
  'نمی‌شود': 'نمی‌شه',
  'می‌شوم': 'می‌شم',
  'نمی‌شوم': 'نمی‌شم',
  'می‌شویم': 'می‌شیم',
  'نمی‌شویم': 'نمی‌شیم',
  'می‌شوید': 'می‌شید',
  'نمی‌شوید': 'نمی‌شید',
  'می‌شوند': 'می‌شن',
  'نمی‌شوند': 'نمی‌شن',
  'بشوم': 'بشم',
  'نشوم': 'نشم',
  'بشویم': 'بشیم',
  'نشویم': 'نشیم',
  'بشوند': 'بشن',
  'نشوند': 'نشن',
  'شویم': 'شیم',
  'شوند': 'شن',
  'می‌کند': 'می‌کنه',
  'نمی‌کند': 'نمی‌کنه',
  'می‌کنند': 'می‌کنن',
  'نمی‌کنند': 'نمی‌کنن',
  'می‌گویند': 'می‌گن',
  'می‌گوید': 'می‌گه',
  'می‌گویم': 'می‌گم',
  'می‌گوییم': 'می‌گیم',
  'می‌دانم': 'می‌دونم',
  'نمی‌دانم': 'نمی‌دونم',
  'می‌دانیم': 'می‌دونیم',
  'نمی‌دانیم': 'نمی‌دونیم',
  'می‌دانید': 'می‌دونید',
  'نمی‌دانید': 'نمی‌دونید',
  'می‌دانند': 'می‌دونن',
  'نمی‌دانند': 'نمی‌دونن',
  'می‌روم': 'می‌رم',
  'می‌روی': 'می‌ری',
  'می‌رود': 'می‌ره',
  'می‌رویم': 'می‌ریم',
  'می‌روید': 'می‌رید',
  'می‌روند': 'می‌رن',
  'نمی‌روم': 'نمی‌رم',
  'نمی‌رود': 'نمی‌ره',
  'نمی‌روند': 'نمی‌رن',
  'زیرا': 'چون',
  'چگونه': 'چطور',
};

/**
 * Standalone «شوم» is ambiguous: it can be the subjunctive verb «I become» or
 * the adjective «ominous». It is only converted after a clear subjunctive
 * trigger; otherwise it is left untouched.
 */
const SHOM_TRIGGERS = new Set([
  'که',
  'تا',
  'اگر',
  'وقتی',
  'شاید',
  'باید',
  'می‌خواهم',
  'می‌خوام',
  'می‌خواهی',
  'می‌خوای',
  'می‌خواهد',
  'می‌خواد',
  'می‌خواهیم',
  'می‌خوایم',
  'می‌خواهید',
  'می‌خواید',
  'می‌خواهند',
  'می‌خوان',
  'می‌توانم',
  'نمی‌توانم',
  'می‌توانی',
  'نمی‌توانی',
  'می‌تواند',
  'نمی‌تواند',
  'می‌توانیم',
  'نمی‌توانیم',
  'می‌توانید',
  'نمی‌توانید',
  'می‌توانند',
  'نمی‌توانند',
  'می‌تونم',
  'نمی‌تونم',
  'می‌تونی',
  'نمی‌تونی',
  'می‌تونه',
  'نمی‌تونه',
  'می‌تونیم',
  'نمی‌تونیم',
  'می‌تونید',
  'نمی‌تونید',
  'می‌تونن',
  'نمی‌تونن',
  'بخواهم',
  'بخواهی',
  'بخواهد',
  'بخواهیم',
  'بخواهید',
  'بخواهند',
  'دارم',
  'داری',
  'دارد',
  'داریم',
  'دارید',
  'دارند',
  'است',
  'قرار',
  'قراره',
]);

function replaceContextualShom(text: string): string {
  let previousWord = '';
  let previousEnd = 0;
  return text.replace(PERSIAN_WORD, (word, offset: number) => {
    if (!isPersianWord(word)) {
      previousWord = word;
      previousEnd = offset + word.length;
      return word;
    }
    // Do not rewrite inside a mixed Latin/Persian identifier.
    if (isWordChar(text[offset - 1]) || isWordChar(text[offset + word.length])) {
      previousWord = word;
      previousEnd = offset + word.length;
      return word;
    }
    // A sentence boundary clears the trigger context.
    if (/[.!؟?\n]/u.test(text.slice(previousEnd, offset))) previousWord = '';
    const replacement =
      word === 'شوم' && SHOM_TRIGGERS.has(previousWord) ? 'شم' : word;
    previousWord = word;
    previousEnd = offset + word.length;
    return replacement;
  });
}

function applyPhraseRules(text: string): string {
  let result = text;
  for (const { pattern, replacement } of PHRASE_REPLACEMENTS) {
    result = result.replace(pattern, replacement);
  }
  return result;
}

function applyWordRules(text: string): string {
  return text.replace(PERSIAN_WORD, (word, offset: number) => {
    if (!isPersianWord(word)) return word;
    // Do not rewrite inside a mixed Latin/Persian identifier.
    if (isWordChar(text[offset - 1]) || isWordChar(text[offset + word.length])) {
      return word;
    }
    return WORD_REPLACEMENTS[word] ?? word;
  });
}

/**
 * «آیا» is a formal yes/no question particle. It is only redundant when it
 * opens a question that actually ends with «؟»; in a statement it changes the
 * meaning and is preserved. Sentence boundaries skip dots inside numbers and
 * domains (a dot must be followed by whitespace or the end of the text).
 */
function dropAyaInQuestions(text: string): string {
  const boundary = /[!؟?\n]|\.(?=\s|$)/g;
  let result = '';
  let cursor = 0;

  for (const match of text.matchAll(boundary)) {
    const end = (match.index ?? 0) + match[0].length;
    result += normalizeAyaChunk(text.slice(cursor, end));
    cursor = end;
  }

  return result + normalizeAyaChunk(text.slice(cursor));
}

function normalizeAyaChunk(chunk: string): string {
  if (!chunk.trimEnd().endsWith('؟')) return chunk;
  return chunk.replace(/^(\s*)آیا\s+/u, '$1');
}

function normalizeSegment(text: string): string {
  return applyWordRules(
    replaceContextualShom(applyPhraseRules(dropAyaInQuestions(text))),
  );
}

/**
 * Convert formal Persian wording to a conservative everyday spoken style.
 * The original string is never mutated; a new string is returned.
 */
export function normalizePersianConversational(text: string): string {
  if (!text) return '';
  return transformUnprotected(text.normalize('NFC'), normalizeSegment);
}
