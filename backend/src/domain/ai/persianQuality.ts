/**
 * Deterministic Persian text quality post-processing for assistant output.
 *
 * This module is intentionally dependency-free and rule-based: it never calls
 * an LLM or an external service. It only rewrites text that already contains
 * Persian letters, protects technical spans (URLs, email, Markdown links,
 * inline/fenced code, identifiers, numbers), and is idempotent.
 *
 * The streaming helper buffers at sentence boundaries only, so the SSE
 * `token` contract stays unchanged while the displayed text and the final
 * text remain identical.
 */

export interface PersianQualityConfig {
  /** Arabic Yeh/Kaf and Alef Maksura -> Persian forms. Default: true. */
  readonly normalizeCharacters?: boolean;
  /** Repeated spaces, line breaks and spacing around punctuation. Default: true. */
  readonly normalizeWhitespace?: boolean;
  /** Conservative ZWNJ insertion (می/نمی + verb, noun + ها/های). Default: true. */
  readonly normalizeHalfSpaces?: boolean;
  /** Persian comma/semicolon/question mark and duplicate punctuation. Default: true. */
  readonly normalizePunctuation?: boolean;
  /** Arabic-Indic digits (٠-٩) -> Persian digits (۰-۹). Default: false. */
  readonly normalizeDigits?: boolean;
}

export interface ResolvedPersianQualityConfig {
  readonly normalizeCharacters: boolean;
  readonly normalizeWhitespace: boolean;
  readonly normalizeHalfSpaces: boolean;
  readonly normalizePunctuation: boolean;
  readonly normalizeDigits: boolean;
}

export const DEFAULT_PERSIAN_QUALITY_CONFIG: ResolvedPersianQualityConfig = Object.freeze({
  normalizeCharacters: true,
  normalizeWhitespace: true,
  normalizeHalfSpaces: true,
  normalizePunctuation: true,
  normalizeDigits: false,
});

function resolveConfig(config?: PersianQualityConfig): ResolvedPersianQualityConfig {
  return {
    normalizeCharacters:
      config?.normalizeCharacters ?? DEFAULT_PERSIAN_QUALITY_CONFIG.normalizeCharacters,
    normalizeWhitespace:
      config?.normalizeWhitespace ?? DEFAULT_PERSIAN_QUALITY_CONFIG.normalizeWhitespace,
    normalizeHalfSpaces:
      config?.normalizeHalfSpaces ?? DEFAULT_PERSIAN_QUALITY_CONFIG.normalizeHalfSpaces,
    normalizePunctuation:
      config?.normalizePunctuation ?? DEFAULT_PERSIAN_QUALITY_CONFIG.normalizePunctuation,
    normalizeDigits: config?.normalizeDigits ?? DEFAULT_PERSIAN_QUALITY_CONFIG.normalizeDigits,
  };
}

/**
 * Persian/Arabic letters, excluding punctuation, digits and diacritics.
 * Arabic Yeh/Kaf are included so they can be converted first.
 */
const FA_LETTER = '\\u0621-\\u063A\\u0641-\\u064A\\u066E-\\u06D3\\u06FA-\\u06FF';
const FA_WORD = `[${FA_LETTER}]+(?:\\u200C[${FA_LETTER}]+)*`;

const HAS_PERSIAN = new RegExp(`[${FA_LETTER}]`);
const PERSIAN_LETTER_ONLY = new RegExp(`^[${FA_LETTER}]$`);
const FA_WORD_PREFIX = new RegExp(`^${FA_WORD}`, 'u');
const DIGIT_ONLY = /^[0-9\u0660-\u0669\u06F0-\u06F9]$/;

const PLACEHOLDER = /\uE000([a-z]+)\uE001/g;

function encodeIndex(index: number): string {
  let n = index + 1;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(97 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

function decodeIndex(encoded: string): number {
  let n = 0;
  for (const char of encoded) n = n * 26 + (char.charCodeAt(0) - 96);
  return n - 1;
}

function isPersianLetter(char: string): boolean {
  return char.length > 0 && PERSIAN_LETTER_ONLY.test(char);
}

function isDigit(char: string): boolean {
  return char.length > 0 && DIGIT_ONLY.test(char);
}

/** Previous/next non-space characters around `index`. */
function neighbours(text: string, index: number): { prev: string; next: string } {
  let i = index - 1;
  while (i >= 0 && (text[i] === ' ' || text[i] === '\t')) i--;
  let j = index + 1;
  while (j < text.length && (text[j] === ' ' || text[j] === '\t')) j++;
  return {
    prev: i >= 0 ? text[i]! : '',
    next: j < text.length ? text[j]! : '',
  };
}

interface ProtectedLine {
  text: string;
  spans: string[];
}

/**
 * Replace technical spans with stable lowercase placeholders. Lowercase-only
 * placeholders cannot be matched by the identifier/acronym/number protectors,
 * so they are never nested or rewritten.
 */
function protectLine(line: string): ProtectedLine {
  const spans: string[] = [];
  const stash = (match: string): string => {
    const index = spans.push(match) - 1;
    return `\uE000${encodeIndex(index)}\uE001`;
  };

  let out = line;
  // Inline code first: URLs/numbers inside it must not be touched.
  out = out.replace(/(`+)([\s\S]*?)\1/g, (match) => stash(match));
  // Full Markdown links/images, then reference links.
  out = out.replace(/!?\[[^\]]*\]\([^)]*\)/g, (match) => stash(match));
  out = out.replace(/!?\[[^\]]*\]\[[^\]]*\]/g, (match) => stash(match));
  // Autolinks.
  out = out.replace(/<https?:\/\/[^>\s]+>/gi, (match) => stash(match));
  out = out.replace(/<mailto:[^>\s]+>/gi, (match) => stash(match));
  // Bare URLs, keeping sentence punctuation outside the protected span.
  out = out.replace(/\b(?:https?:\/\/|ftp:\/\/|www\.)[^\s<>"'`]+/gi, (match) => {
    const trimmed = match.replace(/[.,;:!?،؛؟»«"'`]+$/u, '');
    const trailing = match.slice(trimmed.length);
    return `${stash(trimmed)}${trailing}`;
  });
  // Email addresses.
  out = out.replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, (match) =>
    stash(match),
  );
  // Identifiers with separators (P-207, v1.2.3, XAUUSD/USD, example.com).
  out = out.replace(/\b[A-Za-z][A-Za-z0-9]*(?:[._/-][A-Za-z0-9]+)+\b/g, (match) =>
    stash(match),
  );
  // Alphanumeric identifiers (A207, 207GT, 3D).
  out = out.replace(
    /\b(?:[A-Za-z]+\d+[A-Za-z0-9]*|\d+[A-Za-z][A-Za-z0-9]*)\b/g,
    (match) => stash(match),
  );
  // Uppercase technical acronyms (API, LLM, TTS, XAUUSD, BTC, FVG, HTTP, JSON).
  out = out.replace(/\b[A-Z]{2,}\b/g, (match) => stash(match));
  // Dates, times, and financial/decimal values.
  out = out.replace(/\b\d{4}[/-]\d{1,2}[/-]\d{1,2}\b/g, (match) => stash(match));
  out = out.replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, (match) => stash(match));
  out = out.replace(/\b\d+(?:[.,٬٫]\d+)*\b/g, (match) => stash(match));

  return { text: out, spans };
}

function restore(text: string, spans: string[]): string {
  return text.replace(PLACEHOLDER, (_, encoded: string) => spans[decodeIndex(encoded)] ?? '');
}

function normalizeCharacters(text: string): string {
  return text.replace(/ي/g, 'ی').replace(/ى/g, 'ی').replace(/ك/g, 'ک');
}

/**
 * Remove scripts a Persian assistant should never emit: CJK, Hangul, kana and
 * Cyrillic. Latin stays for model codes/technical terms, and protected spans
 * (code/URLs) are placeholders by the time this runs, so they are untouched.
 */
const UNEXPECTED_SCRIPT =
  /[\u0400-\u04FF\u3040-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uAC00-\uD7AF]/g;

function normalizeArabicDigits(text: string): string {
  return text.replace(/[\u0660-\u0669]/g, (digit) =>
    String.fromCharCode(digit.charCodeAt(0) + 0x06f0 - 0x0660),
  );
}

function collapseLatinPunctuation(text: string): string {
  return text
    .replace(/!{2,}/g, '!')
    .replace(/\?{2,}/g, '?')
    .replace(/,{2,}/g, ',')
    .replace(/;{2,}/g, ';')
    .replace(/\.{3,}/g, '…')
    .replace(/…{2,}/g, '…');
}

function shouldUsePersianPunctuation(
  whole: string,
  index: number,
  guardNumber = false,
): boolean {
  const { prev, next } = neighbours(whole, index);
  if (guardNumber && isDigit(prev) && isDigit(next)) return false;
  return isPersianLetter(prev) || isPersianLetter(next);
}

function convertLatinPunctuation(text: string): string {
  return text
    .replace(/,/g, (match, index: number, whole: string) =>
      shouldUsePersianPunctuation(whole, index, true) ? '،' : match,
    )
    .replace(/;/g, (match, index: number, whole: string) =>
      shouldUsePersianPunctuation(whole, index) ? '؛' : match,
    )
    .replace(/\?/g, (match, index: number, whole: string) =>
      shouldUsePersianPunctuation(whole, index) ? '؟' : match,
    );
}

function collapsePersianPunctuation(text: string): string {
  return text.replace(/؟{2,}/g, '؟').replace(/،{2,}/g, '،').replace(/؛{2,}/g, '؛');
}

function normalizePunctuation(text: string): string {
  let out = collapseLatinPunctuation(text);
  out = convertLatinPunctuation(out);
  return collapsePersianPunctuation(out);
}

const SPACE_BEFORE_COLON_OR_PERIOD = new RegExp(
  `([${FA_LETTER}»”’)\\]])([ \\t]+)([.:])`,
  'g',
);

function normalizeBasicWhitespace(text: string): string {
  return text
    .replace(/[ \t]+/g, ' ')
    .replace(/[ \t]*\u200C[ \t]*/g, '\u200C')
    .replace(/[ \t]+$/u, '');
}

/**
 * Punctuation spacing. Persian punctuation is always tightened; Latin
 * punctuation inside a Persian line only receives a space after it (it is
 * never converted when both neighbours are English, keeping English clauses
 * intact).
 */
function normalizePunctuationSpacing(text: string): string {
  let out = text.replace(/[ \t]+([،؛؟!…])/g, '$1');
  out = out.replace(/[ \t]+([»”’)\]}])/g, '$1');
  out = out.replace(/([«“‘({])[ \t]+/g, '$1');
  out = out.replace(SPACE_BEFORE_COLON_OR_PERIOD, '$1$3');

  // Persian punctuation: exactly one space after it when a word follows.
  out = out.replace(/([،؛؟!…])[ \t]*(?=[^\s،؛؟!…»”’)\]}])/g, '$1 ');

  // Latin punctuation that stayed Latin in mixed text still gets a space.
  out = out.replace(/([,;?])(?=[^\s,;?،؛؟»”’)\]}])/g, (match, index: number, whole: string) => {
    if (match === ',' && isDigit(whole[index - 1] ?? '') && isDigit(whole[index + 1] ?? '')) {
      return match;
    }
    return `${match} `;
  });

  // Period and colon: add a space only in a Persian context, never in numbers.
  out = out.replace(/\./g, (match, index: number, whole: string) => {
    const prev = whole[index - 1] ?? '';
    const next = whole[index + 1] ?? '';
    if (isDigit(prev) || isDigit(next)) return match;
    return isPersianLetter(prev) || isPersianLetter(next) ? '. ' : match;
  });
  out = out.replace(/:/g, (match, index: number, whole: string) => {
    const prev = whole[index - 1] ?? '';
    const next = whole[index + 1] ?? '';
    if (isDigit(prev) || isDigit(next)) return match;
    return isPersianLetter(prev) || isPersianLetter(next) ? ': ' : match;
  });

  return out.replace(/ {2,}/g, ' ');
}

const MI_HALF_SPACE = new RegExp(
  `(^|[\\s([{«"'“‘])(ن?می)[ \\t]+(?=[${FA_LETTER}])`,
  'gu',
);
const PLURAL_HALF_SPACE = new RegExp(
  `(${FA_WORD})[ \\t]+(هایی|هایم|هایت|هایش|هایمان|هایتان|هایشان|های|هاش|هام|هات|هامون|هاتون|هاشون|ها)(?=$|[^${FA_LETTER}\\u200C])`,
  'gu',
);

/** Words that must not be joined to a following "می". */
const MI_STOP = new Set([
  'ها', 'های', 'هایی', 'هایم', 'هایت', 'هایش', 'هایمان', 'هایتان', 'هایشان',
  'و', 'را', 'از', 'به', 'در', 'که', 'با', 'برای', 'تا', 'بر', 'هم',
  'این', 'آن', 'من', 'تو', 'او', 'ما', 'شما', 'است', 'بود', 'شد', 'شده', 'هست', 'نیست',
]);

/** Words that must not take a plural "ها" suffix through the half-space rule. */
const PLURAL_STOP = new Set([
  'و', 'را', 'از', 'به', 'در', 'که', 'با', 'برای', 'تا', 'بر', 'هم',
  'ما', 'شما', 'او', 'من', 'تو', 'می', 'نمی',
  'ها', 'های', 'هایی', 'هایم', 'هایت', 'هایش', 'هایمان', 'هایتان', 'هایشان',
  'است', 'بود', 'شد', 'شده', 'هست', 'نیست',
]);

/** Two-word compounds that Persian writes with a half-space. */
const COMPOUND_SPACE_PAIRS: ReadonlyArray<readonly [string, string]> = [
  ['مد نظر', 'مدنظر'],
  ['دست دوم', 'دستدوم'],
  ['دیگه ای', 'دیگهای'],
  ['خونه ای', 'خونهای'],
  ['هیچ کدام', 'هیچکدام'],
  ['هیچ کدوم', 'هیچکدوم'],
  ['هیچ وقت', 'هیچوقت'],
  ['آن طور', 'آنطور'],
  ['این طور', 'اینطور'],
  ['هم دیگر', 'همدیگر'],
  ['خوش آمد', 'خوشآمد'],
  ['پیش دست', 'پیشدست'],
  ['سر حال', 'سرحال'],
  ['نیم فاصله', 'نیمفاصله'],
];

/** Glued compounds that need a half-space inserted. */
const COMPOUND_GLUED_PAIRS: ReadonlyArray<readonly [string, string]> = [
  ['مدنظر', 'مدنظر'],
  ['دستدوم', 'دستدوم'],
  ['دیگهای', 'دیگهای'],
  ['خونهای', 'خونهای'],
  ['هیچکدام', 'هیچکدام'],
  ['هیچکدوم', 'هیچکدوم'],
  ['هیچوقت', 'هیچوقت'],
  ['آنطور', 'آنطور'],
  ['اینطور', 'اینطور'],
  ['همدیگر', 'همدیگر'],
  ['خوشآمد', 'خوشآمد'],
  ['پیشدست', 'پیشدست'],
  ['سرحال', 'سرحال'],
  ['نیمفاصله', 'نیمفاصله'],
  ['آنها', 'آنها'],
  ['اینها', 'اینها'],
];

/**
 * Common marketplace nouns whose plural is written with a half-space. The
 * normalizer only joins these exact stems, so words such as «تنها» are safe.
 */
const PLURAL_STEMS: readonly string[] = [
  'ماشین', 'آگهی', 'خودرو', 'قیمت', 'تعمیرگاه', 'فروشگاه', 'قطعه', 'برند',
  'مدل', 'شهر', 'بازار', 'کاربر', 'فروشنده', 'خریدار', 'گزینه', 'پیشنهاد',
  'نتیجه', 'جستجو', 'فیلتر', 'تصویر', 'هزینه', 'بودجه', 'درخواست', 'سفارش',
  'محصول', 'مناقصه', 'مزایده', 'مقاله', 'مطلب', 'خبر', 'راهنما', 'دسته',
  'برنامه', 'کلمه', 'جمله', 'سؤال', 'پاسخ', 'جواب', 'راه', 'روش', 'کار',
  'سرویس', 'ویژگی', 'قابلیت', 'مشکل', 'مزیت', 'بررسی', 'تست', 'عکس', 'فیلم',
  'لینک', 'پیام', 'تماس', 'جلسه', 'انتخاب', 'درآمد', 'سود', 'ضرر', 'ریسک',
  'لنت', 'روغن', 'لاستیک', 'باتری', 'دیسک', 'خانه', 'کتاب',
];

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Whole words ending in «ها» that are not plurals and must stay untouched. */
const HA_STOP = new Set(['تنها']);

/**
 * Conservative compound half-spaces:
 *   مد نظر  -> مدنظر      دست دوم -> دستدوم
 *   مدنظرته -> مدنظرته    ماشینها -> ماشینها
 * Only exact curated words are touched; no broad suffix guessing.
 */
function normalizeCompoundHalfSpaces(text: string): string {
  let out = text;

  for (const [from, to] of COMPOUND_SPACE_PAIRS) {
    const pattern = new RegExp(
      `(?<![\\p{L}\\u200C])${escapeRegExp(from).replace(/ /g, '[ \\t]+')}`,
      'gu',
    );
    out = out.replace(pattern, to);
  }

  for (const [from, to] of COMPOUND_GLUED_PAIRS) {
    const pattern = new RegExp(
      `(?<![\\p{L}\\u200C])${escapeRegExp(from)}`,
      'gu',
    );
    out = out.replace(pattern, to);
  }

  for (const stem of PLURAL_STEMS) {
    for (const suffix of ['های', 'هاست', 'ها']) {
      const pattern = new RegExp(
        `(?<![\\p{L}\\u200C])${escapeRegExp(stem)}${suffix}(?=$|[^\\p{L}\\u200C])`,
        'gu',
      );
      out = out.replace(pattern, `${stem}\u200C${suffix}`);
    }
  }

  // Generic plural «ها» at a word end. This is greedy, so stems ending in «ه»
  // keep it (خانه‌ها, برنامه‌ها). «تنها» is the main non-plural exception.
  // «های»/«هاست» stay curated above because «تنهایی»/«تنهاست» are not plurals.
  out = out.replace(
    /(?<![\p{L}\u200C])([\p{L}]{2,})ها(?=$|[^\p{L}\u200C])/gu,
    (match, stem: string) => (HA_STOP.has(match) ? match : `${stem}\u200Cها`),
  );

  return out;
}

/**
 * Conservative half-space rules:
 *   می رود / نمی شود  ->  می‌رود / نمی‌شود
 *   کتاب ها / برنامه های -> کتاب‌ها / برنامه‌های
 * No other ordinary space is replaced.
 */
function normalizeHalfSpaces(text: string): string {
  let out = text.replace(
    MI_HALF_SPACE,
    (match, prefix: string, mi: string, offset: number, whole: string) => {
      const rest = whole.slice(offset + match.length);
      const nextWord = FA_WORD_PREFIX.exec(rest)?.[0] ?? '';
      if (MI_STOP.has(nextWord)) return match;
      return `${prefix}${mi}\u200C`;
    },
  );
  out = out.replace(PLURAL_HALF_SPACE, (match, word: string, suffix: string) => {
    if (PLURAL_STOP.has(word)) return match;
    return `${word}\u200C${suffix}`;
  });
  out = normalizeCompoundHalfSpaces(out);
  return out;
}

function finishWhitespace(text: string): string {
  return text.replace(/ {2,}/g, ' ').replace(/[ \t]+$/u, '');
}

function normalizeLine(line: string, config: ResolvedPersianQualityConfig): string {
  if (!line.trim()) return '';
  const leading = /^[ \t]*/u.exec(line)![0];
  // Four or more leading spaces are treated as an indented code block.
  if (leading.length >= 4) return line;

  const body = line.slice(leading.length);
  if (!HAS_PERSIAN.test(body)) return line;

  const { text, spans } = protectLine(body);
  let out = text;
  if (config.normalizeCharacters) {
    out = normalizeCharacters(out).replace(UNEXPECTED_SCRIPT, '');
  }
  if (config.normalizeDigits) out = normalizeArabicDigits(out);
  if (config.normalizePunctuation) out = normalizePunctuation(out);
  if (config.normalizeWhitespace) out = normalizeBasicWhitespace(out);
  if (config.normalizePunctuation) out = normalizePunctuationSpacing(out);
  if (config.normalizeHalfSpaces) out = normalizeHalfSpaces(out);
  if (config.normalizeWhitespace) out = finishWhitespace(out);
  out = restore(out, spans);
  return leading + out;
}

function isFenceLine(line: string): string | null {
  const match = /^ {0,3}(`{3,}|~{3,})/.exec(line);
  return match?.[1]?.[0] ?? null;
}

function normalizeTextCore(text: string, config: ResolvedPersianQualityConfig): string {
  const normalized = text.replace(/\r\n?/g, '\n');
  const lines = normalized.split('\n');
  const out: string[] = [];
  let inFence = false;
  let fenceChar = '';
  let previousBlank = false;

  for (const line of lines) {
    const fence = isFenceLine(line);
    if (fence) {
      if (!inFence) {
        inFence = true;
        fenceChar = fence;
        out.push(line);
        previousBlank = false;
        continue;
      }
      if (fence === fenceChar) {
        inFence = false;
        fenceChar = '';
        out.push(line);
        previousBlank = false;
        continue;
      }
    }

    if (inFence) {
      out.push(line);
      previousBlank = false;
      continue;
    }

    if (/^[ \t]{4,}/.test(line) && line.trim()) {
      out.push(line);
      previousBlank = false;
      continue;
    }

    if (!line.trim()) {
      if (!previousBlank) {
        out.push('');
        previousBlank = true;
      }
      continue;
    }

    out.push(normalizeLine(line, config));
    previousBlank = false;
  }

  return out.join('\n');
}

function normalizeSegment(text: string, config: ResolvedPersianQualityConfig): string {
  if (!HAS_PERSIAN.test(text)) return text;
  return normalizeTextCore(text, config);
}

/**
 * Normalize a completed Persian assistant answer.
 *
 * Non-string input returns `''`. Text without Persian/Arabic letters is
 * returned byte-for-byte unchanged, so English-only answers are untouched.
 */
export function normalizePersianText(
  input: unknown,
  config?: PersianQualityConfig,
): string {
  if (typeof input !== 'string' || input.length === 0) return '';
  if (!HAS_PERSIAN.test(input)) return input;
  return normalizeTextCore(input, resolveConfig(config)).trim();
}

/** True while an inline code span or Markdown link is still open. */
function hasOpenInlineConstruct(text: string): boolean {
  const backticks = text.split('`').length - 1;
  if (backticks % 2 === 1) return true;
  const opens = text.split('[').length - 1;
  const closes = text.split(']').length - 1;
  return opens > closes;
}

/**
 * Index just after the last complete sentence, including the whitespace that
 * follows its final punctuation. Returns -1 when no complete sentence exists.
 * Dots inside decimals and abbreviations without a following space are ignored.
 */
function lastSentenceBoundary(text: string): number {
  let boundary = -1;
  for (let i = 0; i < text.length; i++) {
    const char = text[i]!;
    const isEnding = char === '!' || char === '?' || char === '؟' || char === '…';
    const isDot = char === '.';
    if (!isEnding && !isDot) continue;
    if (!/\s/.test(text[i + 1] ?? '')) continue;
    if (isDot) {
      const prev = text[i - 1] ?? '';
      let next = i + 1;
      while (next < text.length && (text[next] === ' ' || text[next] === '\t')) next++;
      if (isDigit(prev) || isDigit(text[next] ?? '')) continue;
    }
    let end = i + 1;
    while (end < text.length && (text[end] === ' ' || text[end] === '\t')) end++;
    boundary = end;
  }
  return boundary;
}

/** Normalize a sentence body; the caller manages the separator. */
function normalizeTailBody(body: string, config: ResolvedPersianQualityConfig): string {
  if (!body) return '';
  if (!HAS_PERSIAN.test(body)) return body;
  return normalizeSegment(body, config);
}

export interface PersianStreamNormalizer {
  /** Feed a provider delta; returns text that is safe to emit now. */
  push(chunk: unknown): string;
  /** Emit the remaining buffered sentence. Call once when the stream ends. */
  flush(): string;
}

/**
 * Streaming normalizer with a sentence-sized buffer. It never normalizes an
 * incomplete token fragment: text is emitted only at a complete sentence
 * boundary, and the final `flush()` handles the tail.
 */
export function createPersianStreamNormalizer(
  config?: PersianQualityConfig,
): PersianStreamNormalizer {
  const resolved = resolveConfig(config);
  let buffer = '';
  let inFence = false;
  let fenceChar = '';
  let emittedAny = false;
  let previousBlankLine = false;
  let pendingSpace = false;
  // True when the open line's content has already been emitted sentence by
  // sentence. The next newline then terminates that line instead of opening a
  // blank line.
  let lineEmitted = false;
  // Trailing whitespace is held back so the streamed answer never ends with
  // spaces or blank lines, matching `normalizePersianText(...).trim()`.
  let pendingTrailing = '';

  const emit = (text: string): string => {
    let out = text;
    if (!out) return '';
    if (!emittedAny) {
      out = out.replace(/^\s+/u, '');
    } else if (pendingSpace && !out.startsWith('\n')) {
      out = ` ${out}`;
    }
    pendingSpace = false;
    if (!out) return '';

    const trailing = /[ \t\n]+$/u.exec(out)?.[0] ?? '';
    if (trailing) out = out.slice(0, -trailing.length);
    const prefix = pendingTrailing;
    pendingTrailing = trailing;
    if (!out) {
      pendingTrailing = prefix + trailing;
      return '';
    }

    emittedAny = true;
    return prefix + out;
  };

  const processLine = (line: string): string => {
    const fence = isFenceLine(line);
    if (fence) {
      if (!inFence) {
        inFence = true;
        fenceChar = fence;
      } else if (fence === fenceChar) {
        inFence = false;
        fenceChar = '';
      }
      previousBlankLine = false;
      return emit(`${line}\n`);
    }
    if (inFence) {
      previousBlankLine = false;
      return emit(`${line}\n`);
    }
    if (/^[ \t]{4,}/.test(line) && line.trim()) {
      previousBlankLine = false;
      return emit(`${line}\n`);
    }
    if (!line.trim()) {
      if (previousBlankLine) return '';
      previousBlankLine = true;
      return emit('\n');
    }
    previousBlankLine = false;
    return emit(`${normalizeSegment(line, resolved)}\n`);
  };

  return {
    push(chunk: unknown): string {
      if (typeof chunk !== 'string' || !chunk) return '';
      let incoming = chunk.replace(/\r\n?/g, '\n');
      // A sentence was just emitted and its separator is represented by
      // `pendingSpace`; drop any leading spaces from the next fragment so the
      // boundary keeps exactly one space (as the non-streaming normalizer does).
      if (pendingSpace && buffer === '') incoming = incoming.replace(/^[ \t]+/, '');
      buffer += incoming;
      let out = '';

      let newline = buffer.indexOf('\n');
      while (newline >= 0) {
        const line = buffer.slice(0, newline);
        buffer = buffer.slice(newline + 1);
        if (lineEmitted && !line.trim()) {
          // The newline closes the line whose text is already emitted. Emit the
          // line break itself, then let the *next* newline open a blank line.
          lineEmitted = false;
          pendingSpace = false;
          previousBlankLine = false;
          out += emit('\n');
          newline = buffer.indexOf('\n');
          continue;
        }
        lineEmitted = false;
        out += processLine(line);
        newline = buffer.indexOf('\n');
      }

      // Emit complete sentences from the still-open line, but never inside a
      // fence, an indented code block, or an unfinished link/code span.
      //
      // A sentence that ends exactly at the end of the received text is emitted
      // immediately so speech can start without waiting for the next chunk.
      // Only its separator is deferred; the line-termination flag keeps a
      // following newline byte-identical to the non-streaming normalizer.
      if (!inFence && buffer && !/^[ \t]{4,}/.test(buffer) && !hasOpenInlineConstruct(buffer)) {
        const cut = lastSentenceBoundary(buffer);
        if (cut > 0) {
          const remainder = buffer.slice(cut);
          if (remainder.trim()) {
            const segment = buffer.slice(0, cut);
            buffer = buffer.slice(cut);
            const trailing = /[ \t]+$/u.exec(segment)?.[0] ?? '';
            const body = trailing ? segment.slice(0, -trailing.length) : segment;
            if (body) {
              out += emit(normalizeTailBody(body, resolved));
              if (trailing) pendingSpace = true;
            }
          } else {
            const trailing = /[ \t]+$/u.exec(buffer)?.[0] ?? '';
            const body = trailing ? buffer.slice(0, -trailing.length) : buffer;
            if (body) {
              out += emit(normalizeTailBody(body, resolved));
              buffer = '';
              pendingSpace = trailing.length > 0;
              lineEmitted = true;
              previousBlankLine = false;
            }
          }
        }
      }

      return out;
    },

    flush(): string {
      let out = '';
      if (inFence) {
        out = emit(buffer);
      } else if (buffer) {
        if (/^[ \t]{4,}/.test(buffer) || hasOpenInlineConstruct(buffer)) {
          out = emit(buffer);
        } else {
          const body = buffer.replace(/[ \t]+$/u, '');
          out = emit(normalizeTailBody(body, resolved));
        }
      }
      buffer = '';
      inFence = false;
      fenceChar = '';
      lineEmitted = false;
      // The caller decides whether this is the final answer (trim) or an
      // intermediate round before a tool call (keep the separator).
      out = pendingTrailing + out;
      pendingTrailing = '';
      return out;
    },
  };
}


