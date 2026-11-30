import { AI_LIMITS } from './config.js';
import { searchQueryFromFilters } from './filters.js';
import { dedupeItems, rankItems } from './ranking.js';
import { normalizeDigits, sanitizeText } from './sanitize.js';
import { TOOL_SOURCES } from './tools.js';
import type {
  AiAssistantInput,
  AiEvent,
  AiFilter,
  AiToolItem,
  AiToolName,
  AiToolResult,
  AiToolRunner,
} from './types.js';

/**
 * Local, data-backed assistant.
 *
 * Used when no LLM provider is configured (no ANTHROPIC_API_KEY). It does not
 * invent an answer: it runs the same repository-backed tools, ranks the real
 * rows and streams a short Persian summary of exactly those rows. When a key
 * is configured the provider path takes over and this file is never reached.
 */

const PARTS = /(قطعه|قطعات|لنت|فیلتر|روغن|لاستیک|باتری|دیسک|کمک\s*فنر|شمع|واشر|چراغ|آینه|اگزوز)/;
const WORKSHOPS = /(تعمیرگاه|تعمیرکار|تعمیراتی|تیونر|تیونینگ|مکانیک|صافکار|نقاشی\s*خودرو|سرویس\s*دوره)/;
const TENDERS = /(مناقصه|مناقصات|مزایده|استعلام\s*قیمت)/;
const CONTENT = /(مقاله|مقالات|راهنما|دانشنامه|آموزش|چیست|چطور|چگونه|نکته|نکات)/;
const GREETING = /^(سلام|درود|وقت\s*بخیر|صبح\s*بخیر|شب\s*بخیر|hi|hello|hey)[\s!.,؟]*$/i;
const CAPABILITY = /(چیکار|چه\s*کار|چه\s*بلدی|می\s*تونی|میتونی|قابلیت|چه\s*خدماتی)/;

const STOPWORDS = new Set([
  'بهترین', 'برای', 'در', 'زیر', 'تا', 'از', 'با', 'و', 'یا', 'میخوام', 'می‌خوام', 'میخواهم',
  'می‌خواهم', 'پیدا', 'کن', 'کنید', 'لطفا', 'لطفاً', 'سلام', 'یه', 'یک', 'قیمت', 'چند', 'چقدر',
  'کدام', 'چه', 'رو', 'را', 'هم', 'همه', 'الان', 'حالا', 'خیلی', 'مناسب', 'مورد', 'نیاز', 'دارم',
  'میخواستم', 'می‌خواستم', 'نمایش', 'بده', 'بدهید', 'معرفی', 'کمک',
]);

function compactQuery(raw: string): string {
  const words = normalizeDigits(raw)
    .replace(/[!؟?.,،:;()«»"'\-]/g, ' ')
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length > 1 && !STOPWORDS.has(w));
  return words.slice(0, 8).join(' ');
}

function filterValue(filters: AiFilter[], key: string): string | undefined {
  return filters.find((f) => f.key === key)?.value;
}

function pickTool(text: string): AiToolName {
  if (PARTS.test(text)) return 'search_parts';
  if (WORKSHOPS.test(text)) return 'search_workshops';
  if (TENDERS.test(text)) return 'search_tenders';
  if (CONTENT.test(text)) return 'search_content';
  return 'search_listings';
}

function toolInput(tool: AiToolName, text: string, filters: AiFilter[]): Record<string, unknown> {
  const city = filterValue(filters, 'city');
  const brand = filterValue(filters, 'brand');
  const model = filterValue(filters, 'model');
  const priceMin = Number(filterValue(filters, 'priceMin') ?? 0) || undefined;
  const priceMax = Number(filterValue(filters, 'priceMax') ?? 0) || undefined;
  const yearFrom = Number(filterValue(filters, 'yearFrom') ?? 0) || undefined;
  const yearTo = Number(filterValue(filters, 'yearTo') ?? 0) || undefined;
  const q = compactQuery(text) || searchQueryFromFilters(filters) || text.slice(0, 120);

  switch (tool) {
    case 'search_parts':
      return { q: [q, model].filter(Boolean).join(' ').slice(0, 120) || brand, brand };
    case 'search_workshops':
      return { specialty: [q, model].filter(Boolean).join(' ').slice(0, 120) || undefined, city };
    case 'search_tenders':
      return { q: q || undefined };
    case 'search_content':
      return { q: q || undefined };
    default:
      return {
        brand,
        model,
        city,
        yearFrom,
        yearTo,
        priceMin,
        priceMax,
      };
  }
}

/** Rial → toman, Persian digits, thousands separators. */
export function formatToman(price: number): string {
  const toman = Math.floor(price / 10);
  return `${toman.toLocaleString('fa-IR')} تومان`;
}

function fa(value: number): string {
  return value.toLocaleString('fa-IR');
}

function bullets(items: AiToolItem[], max = 3): string {
  return items
    .slice(0, max)
    .map((item) => {
      const bits = [item.title];
      if (item.price !== undefined) bits.push(formatToman(item.price));
      if (item.city) bits.push(item.city);
      return `• ${bits.join(' — ')}`;
    })
    .join('\n');
}

function composeAnswer(
  tool: AiToolName,
  items: AiToolItem[],
  text: string,
  filters: AiFilter[],
): string {
  const city = filterValue(filters, 'city');
  const count = items.length;
  const where = city ? ` در ${city}` : '';

  if (count === 0) {
    if (tool === 'search_listings') {
      return `با این شرایط آگهی فعالی${where} پیدا نکردم.\nپیشنهاد می‌کنم بازه‌ی قیمت را کمی بازتر کنی یا شهر را حذف کنی؛ در همین گفتگو دوباره بنویس تا دوباره جستجو کنم.`;
    }
    if (tool === 'search_parts') {
      return 'قطعه‌ای با این نام در فروشگاه پیدا نکردم. نام قطعه یا شماره‌ی فنی را دقیق‌تر بنویس (مثلاً «لنت جلو ۲۰۷»).';
    }
    if (tool === 'search_workshops') {
      return `تعمیرگاه تأییدشده‌ای${where} با این تخصص پیدا نکردم. می‌توانی شهر را حذف کنی یا تخصص را کلی‌تر بنویسی.`;
    }
    if (tool === 'search_tenders') {
      return 'مناقصه‌ی فعالی با این موضوع پیدا نکردم. عبارت کوتاه‌تری بنویس تا دوباره بررسی کنم.';
    }
    return 'مطلب مرتبطی در دانشنامه پیدا نکردم. موضوع را ساده‌تر بنویس تا دوباره جستجو کنم.';
  }

  const lines: string[] = [];
  if (tool === 'search_listings') {
    lines.push(`${fa(count)} آگهی مرتبط${where} پیدا کردم:`);
    lines.push(bullets(items));
    lines.push('برای دیدن تصاویر و مشخصات کامل، کارت‌های زیر را باز کن.');
  } else if (tool === 'search_parts') {
    lines.push(`${fa(count)} قطعه در فروشگاه پیدا کردم:`);
    lines.push(bullets(items));
    lines.push('قیمت‌ها از فروشگاه‌های ثبت‌شده است و ممکن است با موجودی لحظه‌ای تغییر کند.');
  } else if (tool === 'search_workshops') {
    lines.push(`${fa(count)} تعمیرگاه${where} پیدا کردم:`);
    lines.push(bullets(items));
    lines.push('برای دیدن آدرس و خدمات، کارت تعمیرگاه را باز کن.');
  } else if (tool === 'search_tenders') {
    lines.push(`${fa(count)} مناقصه‌ی فعال پیدا کردم:`);
    lines.push(bullets(items));
    lines.push('جزئیات و مهلت ارسال پیشنهاد در صفحه‌ی هر مناقصه است.');
  } else {
    lines.push(`${fa(count)} مطلب مرتبط پیدا کردم:`);
    lines.push(bullets(items));
    lines.push('این مطالب از دانشنامه و اخبار خود بازارگاه انتخاب شده‌اند.');
  }
  return lines.join('\n');
}

const DELAY = 18;

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new Error('aborted'));
      return;
    }
    const timer = setTimeout(resolve, ms);
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        reject(new Error('aborted'));
      },
      { once: true },
    );
  });
}

/** Split into word-sized chunks so the client renders a real typing stream. */
function* chunks(answer: string): Generator<string> {
  const lines = answer.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const words = lines[i].split(' ');
    for (let w = 0; w < words.length; w++) {
      const suffix = w === words.length - 1 ? '' : ' ';
      yield words[w] + suffix;
    }
    if (i < lines.length - 1) yield '\n';
  }
}

export async function* runLocalAssistant(
  input: AiAssistantInput,
  filters: AiFilter[],
  fallback: string,
  tools: AiToolRunner,
  signal: AbortSignal,
): AsyncGenerator<AiEvent> {
  const lastUser = [...input.messages].reverse().find((m) => m.role === 'user');
  const raw = lastUser?.content ?? '';
  const text = normalizeDigits(raw).trim();
  const safeText = sanitizeText(text, AI_LIMITS.maxMessageChars);

  const emitText = async function* (answer: string): AsyncGenerator<AiEvent> {
    for (const chunk of chunks(answer)) {
      if (signal.aborted) {
        yield { type: 'error', code: 'ai_timeout', fallback };
        return;
      }
      yield { type: 'token', text: chunk };
      await sleep(DELAY, signal);
    }
  };

  if (!safeText) {
    yield { type: 'token', text: 'سؤالت را بنویس تا در بازارگاه جستجو کنم.' };
    yield { type: 'done' };
    return;
  }

  if (GREETING.test(safeText)) {
    const answer =
      'سلام! من دستیار بازارگاه تیم دیسیژن هستم.\nمی‌توانم در آگهی‌ها، قطعات یدکی، تعمیرگاه‌ها، مناقصه‌ها و دانشنامه جستجو کنم.\nمثلاً بپرس: «لودر کوماتسو زیر ۱۵ میلیارد در اصفهان» یا «لنت جلو پژو ۲۰۷».';
    for await (const event of emitText(answer)) yield event;
    yield { type: 'done' };
    return;
  }

  if (CAPABILITY.test(safeText) && safeText.length < 60) {
    const answer =
      'می‌توانم این کارها را انجام بدهم:\n• جستجوی آگهی خودرو و ماشین‌آلات با شهر، برند، سال و بودجه\n• پیدا کردن قطعه در فروشگاه‌های ثبت‌شده\n• معرفی تعمیرگاه‌ها و تیونرهای تأییدشده\n• مناقصه‌های فعال و مطالب دانشنامه\nهر سؤالی داری همان‌جا بنویس؛ نتایج با مشخصات واقعی همین بازارگاه نشان داده می‌شود.';
    for await (const event of emitText(answer)) yield event;
    yield { type: 'done' };
    return;
  }

  const tool = pickTool(safeText);
  const source = TOOL_SOURCES[tool];
  yield { type: 'source_start', source };

  let result: AiToolResult | null = null;
  try {
    result = await tools.run(tool, toolInput(tool, safeText, filters));
  } catch {
    result = null;
  }

  if (signal.aborted) {
    yield { type: 'error', code: 'ai_timeout', fallback };
    yield { type: 'done' };
    return;
  }

  const items = result?.items ?? [];
  yield { type: 'source_done', source, count: items.length };

  // Keep the numeric `price` for the prose answer; the SSE `results` payload
  // uses a display string (toman), so build that shape separately.
  const ranked = rankItems(dedupeItems(items), { filters, query: safeText })
    .slice(0, AI_LIMITS.maxItemsInResults);
  const displayItems = ranked.map(
    ({ id, type, title, subtitle, price, city, url, imageUrl, matchScore, source: src }) => ({
      id,
      type,
      title,
      subtitle,
      price: price === undefined ? undefined : formatToman(price),
      city,
      url,
      imageUrl,
      matchScore,
      source: src,
    }),
  );

  if (items.length === 0) {
    // Let the UI explain the empty result through the regular answer stream.
    const answer = composeAnswer(tool, [], safeText, filters);
    for await (const event of emitText(answer)) yield event;
    yield { type: 'results', items: [] };
    yield { type: 'done' };
    return;
  }

  const answer = composeAnswer(tool, ranked, safeText, filters);
  for await (const event of emitText(answer)) yield event;
  yield { type: 'results', items: displayItems };
  yield { type: 'done' };
}
