import type { AiAssistantInput, AiFilter } from './types.js';
import { normalizeDigits, sanitizeText } from './sanitize.js';

const BRANDS: Record<string, string> = {
  'تویوتا': 'toyota', toyota: 'toyota',
  'نیسان': 'nissan', nissan: 'nissan',
  'پژو': 'peugeot', peugeot: 'peugeot',
  'رنو': 'renault', renault: 'renault',
  'سایپا': 'saipa', saipa: 'saipa',
  'ایرانخودرو': 'iran-khodro', 'ایران خودرو': 'iran-khodro',
  'هیوندا': 'hyundai', hyundai: 'hyundai',
  'کیا': 'kia', kia: 'kia',
  'فولکس': 'volkswagen', volkswagen: 'volkswagen',
  'ب ام و': 'bmw', bmw: 'bmw',
  'مرسدس': 'mercedes', mercedes: 'mercedes',
  'مازراتی': 'maserati', maserati: 'maserati',
};

const CATEGORIES: Record<string, string> = {
  'خودرو': 'خودرو', 'ماشین': 'خودرو', 'لیستینگ': 'خودرو',
  'قطعه': 'قطعات', 'قطعات': 'قطعات', 'لوازم': 'قطعات',
  'تعمیرکار': 'تعمیرگاه', 'تعمیرگاه': 'تعمیرگاه', 'تیونر': 'تعمیرگاه',
  'مناقصه': 'مناقصه', tender: 'مناقصه',
  'مقاله': 'مقالات', 'اخبار': 'مقالات', 'راهنما': 'مقالات',
};

function toNumber(raw: string): number {
  return Number(raw.replace(/[^\d]/g, ''));
}

const AMOUNT_SCALES: Readonly<Record<string, number>> = {
  هزار: 1_000,
  میلیون: 1_000_000,
  ملیون: 1_000_000,
  میلیارد: 1_000_000_000,
  ملیارد: 1_000_000_000,
};

/** Parse «500 هزار», «2 میلیارد و 500 میلیون» or a plain number. */
function parseAmountPhrase(phrase: string): number {
  let total = 0;
  let current = 0;
  for (const token of phrase.split(/\s+/).filter(Boolean)) {
    if (token === 'و') continue;
    const scale = AMOUNT_SCALES[token];
    if (scale !== undefined) {
      total += (current || 1) * scale;
      current = 0;
      continue;
    }
    const value = Number(token.replace(/[,٬]/g, ''));
    if (Number.isFinite(value)) current = value;
  }
  return total + current;
}

/** Deterministic, offline extraction of the filters shown in `intent`. */
export function extractFilters(input: AiAssistantInput): AiFilter[] {
  const lastUser = [...input.messages].reverse().find((m) => m.role === 'user');
  const raw = lastUser?.content ?? '';
  const text = normalizeDigits(raw);
  const filters: AiFilter[] = [];
  const push = (key: string, label: string, value: string) => {
    const clean = sanitizeText(value, 120);
    if (clean && !filters.some((f) => f.key === key && f.value === clean)) {
      filters.push({ key, label, value: clean });
    }
  };

  const city = sanitizeText(input.context?.city, 100);
  if (city) push('city', 'شهر', city);
  const cityMatch = /(?:در\s+)?شهر\s+([\u0600-\u06FFa-zA-Z][\u0600-\u06FFa-zA-Z\s]{1,24})/u.exec(text);
  if (cityMatch && !filters.some((f) => f.key === 'city')) {
    push('city', 'شهر', cityMatch[1]);
  }

  for (const [alias, canonical] of Object.entries(BRANDS)) {
    if (text.toLowerCase().includes(alias.toLowerCase())) {
      push('brand', 'برند', canonical);
      break;
    }
  }

  const modelMatch = /مدل\s+([\u0600-\u06FFa-zA-Z0-9-]{2,30})/u.exec(text);
  if (modelMatch) push('model', 'مدل', modelMatch[1]);

  const years = [...text.matchAll(/(?:سال\s*)?((?:19|20)\d{2})/g)].map((m) => toNumber(m[1]));
  if (years.length) {
    push('yearFrom', 'سال از', String(Math.min(...years)));
    push('yearTo', 'سال تا', String(Math.max(...years)));
  }

  const pricePrefix = /(زیر|تا|کمتر\s*از|بالای|بیشتر\s*از|از)\s+/g;
  const amountPattern =
    /^(\d[\d,.]*(?:\s*(?:هزار|میلیون|ملیون|میلیارد|ملیارد))?(?:\s*و\s*\d[\d,.]*(?:\s*(?:هزار|میلیون|ملیون|میلیارد|ملیارد))?)*)/;
  for (const match of text.matchAll(pricePrefix)) {
    const rest = text.slice((match.index ?? 0) + match[0].length);
    const amountMatch = amountPattern.exec(rest);
    if (!amountMatch) continue;
    const phrase = amountMatch[0].trim();
    if (!phrase) continue;

    const after = rest.slice(amountMatch[0].length).trimStart();
    const currency = /^(تومان|تومن)(?=\s|$|[،؛,.!؟])/.exec(after)?.[1] ?? '';
    const hasScale = /(?:هزار|میلیون|ملیون|میلیارد|ملیارد)/.test(phrase);
    const amount = parseAmountPhrase(phrase);
    if (!amount) continue;
    // A bare «۵۰۰ تومان» is marketplace slang for a larger budget, but the
    // missing scale is ambiguous. Do not emit a misleading deterministic
    // filter; the model still sees the sentence and can clarify.
    if (!hasScale && currency && amount < 1000) continue;
    // Keep the existing year guard for a plain 4-digit number: Gregorian and
    // Persian model years are not budgets.
    if (
      !hasScale &&
      !currency &&
      ((amount >= 1900 && amount <= 2100) || (amount >= 1300 && amount <= 1500))
    ) {
      continue;
    }

    const upper = /زیر|تا|کمتر/.test(match[1]!);
    push(
      upper ? 'priceMax' : 'priceMin',
      upper ? 'قیمت تا' : 'قیمت از',
      String(amount),
    );
  }

  for (const [keyword, label] of Object.entries(CATEGORIES)) {
    if (text.toLowerCase().includes(keyword.toLowerCase())) {
      push('category', 'دسته', label);
      break;
    }
  }

  const query = sanitizeText(raw, 140);
  if (query) push('q', 'جستجو', query);
  return filters;
}

export function searchQueryFromFilters(filters: AiFilter[]): string {
  return filters.find((f) => f.key === 'q')?.value ?? '';
}

export function fallbackSearchUrl(filters: AiFilter[]): string {
  const q = searchQueryFromFilters(filters);
  const city = filters.find((f) => f.key === 'city')?.value;
  const params = new URLSearchParams({ q });
  if (city) params.set('city', city);
  return `/search?${params.toString()}`;
}
