/**
 * Cilla Mini pause rules.
 *
 * Cilla Mini responds to ordinary commas and full stops. The default `light`
 * mode adds one comma after curated conversational verbs; the old heavy `.،`
 * marker remains available as `strong` for A/B listening, but it can make
 * short answers sound choppy.
 *
 * The marker is added only after an explicit, curated word. There is
 * deliberately no broad suffix test: a word such as «مردم», «کریم», «قدیم»,
 * «نیم» or «روشن» must never receive a pause merely because it shares a final
 * character with a verb form.
 *
 * To extend the behaviour after new listening tests, add the exact word to the
 * relevant rule below. The main formatter derives its lookup set from these
 * rules automatically.
 */

export type CillaPauseMode = 'off' | 'light' | 'strong';

export interface CillaPauseOptions {
  /** `off` keeps the text untouched; `light` adds `،`; `strong` adds `.،`. */
  mode?: CillaPauseMode;
}

export interface CillaPauseRule {
  /** Persian ending this rule documents. */
  ending: string;
  /** Why this ending is safe to target. */
  description: string;
  /** Exact words that receive `.،` when followed by more speech. */
  words: readonly string[];
}

export const CILLA_PAUSE_RULES: readonly CillaPauseRule[] = [
  {
    ending: 'م',
    description: 'first-person singular conversational verbs (present and past)',
    words: [
      'می‌تونم',
      'نمی‌تونم',
      'می‌خوام',
      'نمی‌خوام',
      'می‌دونم',
      'نمی‌دونم',
      'می‌فهمم',
      'نمی‌فهمم',
      'می‌بینم',
      'نمی‌بینم',
      'می‌گم',
      'نمی‌گم',
      'می‌آم',
      'نمی‌آم',
      'می‌رم',
      'نمی‌رم',
      'می‌خورم',
      'نمی‌خورم',
      'می‌کنم',
      'نمی‌کنم',
      'می‌شم',
      'نمی‌شم',
      'بشم',
      'نشم',
      'می‌مونم',
      'نمی‌مونم',
      'می‌شینم',
      'نمی‌شینم',
      'می‌پسندم',
      'نمی‌پسندم',
      'می‌بندم',
      'نمی‌بندم',
      'دارم',
      'ندارم',
      'هستم',
      'نیستم',
      'گفتم',
      'رفتم',
      'دیدم',
      'دادم',
      'کردم',
      'بودم',
      'شدم',
      'خریدم',
      'آمدم',
      'خوردم',
      'نوشیدم',
      'شنیدم',
      'نشستم',
      'برخاستم',
      'گذاشتم',
      'داشتم',
      'خواستم',
      'توانستم',
      'بستم',
      'شکستم',
      'پرسیدم',
    ],
  },
  {
    ending: 'شم',
    description: 'first-person singular verbs whose present stem ends in «ش»',
    words: [
      'می‌شم',
      'نمی‌شم',
      'بشم',
      'نشم',
      'می‌پوشم',
      'نمی‌پوشم',
      'می‌کشم',
      'نمی‌کشم',
      'می‌جوشم',
      'نمی‌جوشم',
      'می‌فروشم',
      'نمی‌فروشم',
    ],
  },
  {
    ending: 'نم',
    description: 'first-person singular verbs whose present stem ends in «ن»',
    words: [
      'می‌تونم',
      'نمی‌تونم',
      'می‌دونم',
      'نمی‌دونم',
      'می‌بینم',
      'نمی‌بینم',
      'می‌کنم',
      'نمی‌کنم',
      'می‌مونم',
      'نمی‌مونم',
      'می‌شینم',
      'نمی‌شینم',
    ],
  },
  {
    ending: 'یم',
    description: 'first-person plural conversational verbs (present and past)',
    words: [
      'می‌تونیم',
      'نمی‌تونیم',
      'می‌خوایم',
      'نمی‌خوایم',
      'می‌دونیم',
      'نمی‌دونیم',
      'می‌فهمیم',
      'نمی‌فهمیم',
      'می‌بینیم',
      'نمی‌بینیم',
      'می‌گیم',
      'نمی‌گیم',
      'می‌ریم',
      'نمی‌ریم',
      'می‌خوریم',
      'نمی‌خوریم',
      'می‌کنیم',
      'نمی‌کنیم',
      'می‌شیم',
      'نمی‌شیم',
      'بشیم',
      'نشیم',
      'می‌مونیم',
      'نمی‌مونیم',
      'می‌شینیم',
      'نمی‌شینیم',
      'داریم',
      'نداریم',
      'هستیم',
      'نیستیم',
      'بدیم',
      'دیدیم',
      'دادیم',
      'کردیم',
      'بودیم',
      'شدیم',
      'خریدیم',
      'آمدیم',
      'خوردیم',
      'نوشیدیم',
      'شنیدیم',
      'پرسیدیم',
      'رفتیم',
      'گفتیم',
      'نشستیم',
      'برخاستیم',
      'گذاشتیم',
      'داشتیم',
      'خواستیم',
      'توانستیم',
      'بستیم',
      'شکستیم',
    ],
  },
  {
    ending: 'شیم',
    description: 'first-person plural verbs whose present stem ends in «ش»',
    words: [
      'می‌شیم',
      'نمی‌شیم',
      'بشیم',
      'نشیم',
      'می‌پوشیم',
      'نمی‌پوشیم',
      'می‌کشیم',
      'نمی‌کشیم',
      'می‌جوشیم',
      'نمی‌جوشیم',
      'می‌فروشیم',
      'نمی‌فروشیم',
    ],
  },
  {
    ending: 'نیم',
    description: 'first-person plural verbs whose present stem ends in «ن»',
    words: [
      'می‌تونیم',
      'نمی‌تونیم',
      'می‌دونیم',
      'نمی‌دونیم',
      'می‌بینیم',
      'نمی‌بینیم',
      'می‌کنیم',
      'نمی‌کنیم',
      'می‌مونیم',
      'نمی‌مونیم',
      'می‌شینیم',
      'نمی‌شینیم',
    ],
  },
  {
    ending: 'تم',
    description: 'past first-person singular verbs whose stem ends in «ت»',
    words: [
      'گفتم',
      'رفتم',
      'نشستم',
      'برخاستم',
      'گذاشتم',
      'داشتم',
      'خواستم',
      'توانستم',
      'بستم',
      'شکستم',
      'هستم',
      'نیستم',
    ],
  },
  {
    ending: 'دیم',
    description: 'past first-person plural verbs whose stem ends in «د»',
    words: [
      'دیدیم',
      'دادیم',
      'کردیم',
      'بودیم',
      'شدیم',
      'خریدیم',
      'آمدیم',
      'خوردیم',
      'نوشیدیم',
      'شنیدیم',
      'پرسیدیم',
    ],
  },
  {
    ending: 'ندیم',
    description: 'first-person plural verbs whose present stem ends in «ند»',
    words: [
      'می‌پسندیم',
      'نمی‌پسندیم',
      'می‌بندیم',
      'نمی‌بندیم',
    ],
  },
];

const PAUSE_WORDS = new Set(
  CILLA_PAUSE_RULES.flatMap((rule) => rule.words),
);

/** True only for an explicitly curated conversational verb form. */
export function isCillaPauseWord(word: string): boolean {
  return PAUSE_WORDS.has(word);
}

/**
 * Modal and auxiliary forms where a comma would split the verb phrase:
 * «می‌تونم، چک کنم» or «می‌شه، یه کاری کرد» sound broken.
 */
const NO_PAUSE_WORDS = new Set([
  'می‌تونم',
  'نمی‌تونم',
  'می‌تونیم',
  'نمی‌تونیم',
  'می‌تونید',
  'نمی‌تونید',
  'می‌تونن',
  'نمی‌تونن',
  'می‌شه',
  'نمی‌شه',
  'می‌شم',
  'نمی‌شم',
  'می‌شیم',
  'نمی‌شیم',
  'می‌شید',
  'نمی‌شید',
  'می‌شن',
  'نمی‌شن',
  'بشم',
  'نشم',
  'بشیم',
  'نشیم',
  'بشید',
  'نشید',
  'بشن',
  'نشن',
  'باید',
  'نباید',
]);

/** Common subjunctive complements: «می‌خوام بگم» must not become «می‌خوام، بگم». */
const SUBJUNCTIVE_WORDS = new Set([
  'بگم', 'بگی', 'بگه', 'بگیم', 'بگید', 'بگن',
  'ببینم', 'ببینی', 'ببینه', 'ببینیم', 'ببینید', 'ببینن',
  'برم', 'بری', 'بره', 'بریم', 'برید', 'برن',
  'بیام', 'بیای', 'بیاد', 'بیایم', 'بیاید', 'بیان',
  'کنم', 'کنی', 'کنه', 'کنیم', 'کنید', 'کنن',
  'بدم', 'بدی', 'بده', 'بدیم', 'بدید', 'بدن',
  'بشم', 'بشی', 'بشه', 'بشیم', 'بشید', 'بشن',
  'بمونم', 'بمونی', 'بمونه', 'بمونیم', 'بمونید', 'بمونن',
  'بذارم', 'بذاری', 'بذاره', 'بذاریم', 'بذارید', 'بذارن',
  'بخرم', 'بخری', 'بخره', 'بخریم', 'بخرید', 'بخرن',
  'بفروشم', 'بفروشی', 'بفروشه', 'بفروشیم', 'بفروشید', 'بفروشن',
  'بپرسم', 'بپرسی', 'بپرسه', 'بپرسیم', 'بپرسید', 'بپرسن',
  'بگیرم', 'بگیری', 'بگیره', 'بگیریم', 'بگیرید', 'بگیرن',
  'بشینم', 'بشینی', 'بشینه', 'بشینیم', 'بشینید', 'بشینن',
  'بزنم', 'بزنی', 'بزنه', 'بزنیم', 'بزنید', 'بزنن',
  'بکشم', 'بکشی', 'بکشه', 'بکشیم', 'بکشید', 'بکشن',
  'بیارم', 'بیاری', 'بیاره', 'بیاریم', 'بیارید', 'بیارن',
]);

/** Present progressive forms: «دارم می‌رم» stays one phrase. */
const PROGRESSIVE_PREFIX = /^(?:می|نمی)\u200c?[\u0600-\u06FF]/u;
const NEXT_WORDS = /[\p{Script=Arabic}\u200c]+/gu;

/** A word only gets the marker when more speech follows it. */
const NEXT_IS_SPEECH = /^\s+[\p{L}\p{N}]/u;
const NEXT_IS_PUNCTUATION = /^\s*[.!؟?،؛:…]/u;

function applyPauseRulesToSegment(text: string, marker: string): string {
  let result = '';
  let lastIndex = 0;

  for (const match of text.matchAll(/[\p{Script=Arabic}\u200c]+/gu)) {
    const word = match[0];
    const start = match.index ?? 0;
    const end = start + word.length;
    result += text.slice(lastIndex, end);
    lastIndex = end;

    if (!isCillaPauseWord(word)) continue;
    if (NO_PAUSE_WORDS.has(word)) continue;
    // Never split a mixed Latin/Persian identifier with a pause.
    if (/[\p{L}\p{N}\u200c]/u.test(text[start - 1] ?? '')) continue;

    const rest = text.slice(end);
    // Skip punctuation and the end of the utterance. Adding a marker there
    // would duplicate an existing stop or create malformed punctuation.
    if (NEXT_IS_PUNCTUATION.test(rest)) continue;
    // The marker is a pause between spoken words, not a replacement for the
    // final period at the end of the whole answer.
    if (!NEXT_IS_SPEECH.test(rest)) continue;

    // Do not insert a comma inside a progressive, modal or subjunctive verb
    // phrase. Two-word lookahead catches «می‌خوایم انجام بدیم» too.
    const nextWords = rest.trim().match(NEXT_WORDS)?.slice(0, 2) ?? [];
    const next = nextWords[0] ?? '';
    const second = nextWords[1] ?? '';
    if (next && (PROGRESSIVE_PREFIX.test(next) || SUBJUNCTIVE_WORDS.has(next))) {
      continue;
    }
    if (second && SUBJUNCTIVE_WORDS.has(second)) continue;

    result += marker;
  }

  return result + text.slice(lastIndex);
}

/**
 * Apply the curated Cilla Mini pause pattern to conversational verb endings.
 * The original string is never mutated; a new string is returned.
 *
 * Default is `off`: the model's own commas and full stops already shape the
 * sentence, and injecting extra commas after verbs caused broken phrases such
 * as «دارم می‌رم، بازار». `light` and `strong` remain available for A/B.
 */
export function applyCillaPauses(
  text: string,
  options: CillaPauseOptions = {},
): string {
  if (!text) return '';
  const mode = options.mode ?? 'off';
  if (mode === 'off') return text;
  const marker = mode === 'strong' ? '.،' : '،';
  return text
    .split(/(```[\s\S]*?```|`[^`\n]*`|https?:\/\/[^\s]+|www\.[^\s]+)/g)
    .map((part, index) =>
      index % 2 === 1 ? part : applyPauseRulesToSegment(part, marker),
    )
    .join('');
}
