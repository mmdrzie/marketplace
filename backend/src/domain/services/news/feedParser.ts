import { createHash } from 'node:crypto';

export interface ParsedFeedItem {
  title: string;
  link: string;
  guid: string;
  publishedAt: string | null;
  summary: string;
  content: string;
  categories: string[];
  imageUrl: string | null;
  sourceName: string;
  sourceUrl: string | null;
}

export interface ParsedFeed {
  title: string;
  items: ParsedFeedItem[];
}

export const NEWS_CATEGORY_SLUGS = [
  'car_news',
  'motorcycle_news',
  'truck_news',
  'industrial_news',
  'agri_news',
  'market_prices',
  'regulations',
] as const;

export type NewsCategorySlug = (typeof NEWS_CATEGORY_SLUGS)[number];

const AUTOMOTIVE_KEYWORDS = /خودرو|سواری|موتورسیکلت|موتور[\s-]?سیکلت|کامیون|کامیونت|کشنده|(?<![\p{L}\p{M}])تریلی(?![\p{L}\p{M}])|اتوبوس|مینی[\s-]?بوس|لودر|بیل[\s-]?مکانیکی|لیفتراک|تراکتور|کمباین|ماشین[\s-]?آلات|راه[\s-]?سازی|ادوات کشاورزی|قطعات یدکی|قطعه یدکی|لوازم یدکی|لاستیک|رینگ|بنزین|گازوئیل|گازوییل|هیبرید|واردات خودرو|ترخیص خودرو|شماره[\s-]?گذاری|قیمت خودرو|بازار خودرو|خرید خودرو|فروش خودرو|پیش[\s-]?فروش|قرعه[\s-]?کشی|ایران[\s-]?خودرو|سایپا|پارس خودرو|مدیران خودرو|کرمان موتور|گروه بهمن|بهمن موتور|گلرنگ|تیگو|پژو|سمند|دنا|شاهین|کوییک|تارا|رانا|ساینا|هایما|فیدلیتی|دیگنیتی|(?<![\p{L}\p{M}])جک(?![\p{L}\p{M}])|ام[\s-]?وی[\s-]?ام|(?<![\p{L}\p{M}])چری(?![\p{L}\p{M}])|هیوندای|(?<![\p{L}\p{M}])کیا(?![\p{L}\p{M}])|تویوتا|بنز|بی[\s-]?ام[\s-]?و|فولکس|(?<![\p{L}\p{M}])رنو|نیسان|هوندا|دوو|شاین|اریس|فونیکس|اکستریم|جینس|فیات|آبارث|جیلی|چانگان|لکسوس|مزدا|اشکودا|سیتروئن|پورشه|فورد|شورولت|کادیلاک|BYD|صنعت خودرو|شرکت خودروسازی|تولید خودرو|صادرات خودرو|خودرونامه/iu;

const IRRELEVANT_NEWS_KEYWORDS = /تصادف|سقوط|کشته|جان[\s-]?باخت|مجروح|زخمی|درگذشت|فوت|سرقت|توقیف|پلیس|آتش[\s‌-]?سوزی|انفجار|قتل|دستگیری|بازداشت|زندان|محکوم|خسارت[\s‌-]?دید|آسیب[\s‌-]?دید|واژگون|(?:ورود|خروج)\s+(?:بیش\s+از\s+)?[\d۰-۹,،]+\s*(?:هزار|میلیون)?\s*خودرو\s+(?:به|از)\s+/iu;

const CATEGORY_KEYWORDS: Array<{ slug: NewsCategorySlug; patterns: RegExp[] }> = [
  {
    slug: 'regulations',
    patterns: [/مقررات|آیین[\s-]?نامه|بخشنامه|گمرک|ترخیص|واردات|تعرفه|حقوق ورودی|شماره[\s-]?گذاری|مصوبه|قانون|ثبت سفارش|استاندارد/],
  },
  {
    slug: 'motorcycle_news',
    patterns: [/موتورسیکلت|موتور سیکلت|دوچرخ|اسکوتر/],
  },
  {
    slug: 'truck_news',
    patterns: [/کامیون|کامیونت|اتوبوس|مینی[\s-]?بوس|کشنده|تریلی|ناوگان تجاری|حمل[\s-]?ونقل/],
  },
  {
    slug: 'agri_news',
    patterns: [/تراکتور|کمباین|کشاورز|کشاورزی|ادوات کشاورزی|ماشین[\s-]?آلات کشاورزی/],
  },
  {
    slug: 'industrial_news',
    patterns: [/لودر|بیل[\s-]?مکانیکی|ماشین[\s-]?آلات|راهسازی|راه سازی|لیفتراک|ماشین[\s-]?آلات صنعتی|تجهیزات صنعتی/],
  },
  {
    slug: 'market_prices',
    patterns: [/قیمت|بازار|معامله|تورم|گرانی|تخفیف|بورس کالا|فروش|تقاضا|عرضه/],
  },
  {
    slug: 'car_news',
    patterns: [/خودرو|پژو|سمند|دنا|شاهین|کوییک|تارا|رانا|ساینا|هایما|تیگو|چری|ایران[\s-]?خودرو|سایپا|مدیران خودرو|کرمان موتور|تیونینگ|سوپراسپرت|ابرخودرو|فراری|لامبورگینی|پورشه|مرسدس|آئودی|بوگاتی|مک[\s-]?لارن|کوروت|موستانگ|کامارو|مزدا|لکسوس|تویوتا|هیوندای|کیا|فولکس|رنو|نیسان|هوندا|جیلی|چانگان/],
  },
];

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ldquo: '«', rdquo: '»',
  laquo: '«', raquo: '»', hellip: '…', ndash: '–', mdash: '—', zwnj: '\u200c', zwj: '\u200d',
};

export function decodeXmlEntities(input: string): string {
  let value = String(input ?? '');
  value = value.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
  value = value.replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => {
    const code = Number.parseInt(hex, 16);
    return Number.isFinite(code) ? String.fromCodePoint(code) : '';
  });
  value = value.replace(/&#(\d+);/g, (_, dec: string) => {
    const code = Number.parseInt(dec, 10);
    return Number.isFinite(code) ? String.fromCodePoint(code) : '';
  });
  value = value.replace(/&([a-z]+);/gi, (match, name: string) => NAMED_ENTITIES[name.toLowerCase()] ?? match);
  return value;
}

export function stripHtml(input: string): string {
  return decodeXmlEntities(
    String(input ?? '')
      .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(/\s+/g, ' ')
    .trim();
}

export function cleanFeedText(input: string): string {
  return stripHtml(input);
}

function escapeHtml(input: string): string {
  return String(input ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function firstTag(block: string, tagNames: string[]): string {
  for (const tag of tagNames) {
    const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}>`, 'i');
    const match = regex.exec(block);
    if (match && match[1].trim()) return match[1].trim();
  }
  return '';
}

function firstAttr(block: string, tagNames: string[], attr: string): string {
  for (const tag of tagNames) {
    const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`<${escaped}\\b[^>]*\\b${attr}\\s*=\\s*["']([^"']+)["'][^>]*>`, 'i');
    const match = regex.exec(block);
    if (match?.[1]) return match[1].trim();
  }
  return '';
}

function extractCategories(block: string): string[] {
  const categories: string[] = [];
  const regex = /<category(?:\s[^>]*)?>([\s\S]*?)<\/category>/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(block)) !== null) {
    const text = cleanFeedText(match[1]);
    if (text) categories.push(text);
  }
  const termRegex = /<category\b[^>]*\bterm\s*=\s*["']([^"']+)["'][^>]*>/gi;
  while ((match = termRegex.exec(block)) !== null) {
    const text = cleanFeedText(match[1]);
    if (text && !categories.includes(text)) categories.push(text);
  }
  return Array.from(new Set(categories)).slice(0, 12);
}

function extractLink(block: string, feedUrl: string): string {
  const rssLink = firstTag(block, ['link']);
  if (rssLink) {
    const cleaned = cleanFeedText(rssLink);
    if (/^https?:\/\//i.test(cleaned)) return cleaned;
    if (cleaned.startsWith('/')) {
      try { return new URL(cleaned, feedUrl).toString(); } catch { /* ignore */ }
    }
  }
  const atomLink = firstAttr(block, ['link'], 'href');
  if (atomLink) {
    try { return new URL(atomLink, feedUrl).toString(); } catch { return atomLink; }
  }
  const guid = cleanFeedText(firstTag(block, ['guid', 'id']));
  if (/^https?:\/\//i.test(guid)) return guid;
  return '';
}

function toImageUrl(raw: string | undefined | null): string | null {
  const value = String(raw ?? '').trim();
  if (!value) return null;
  const normalized = value.startsWith('//') ? `https:${value}` : value;
  return /^https?:\/\//i.test(normalized) ? normalized : null;
}

function extractImage(block: string): string | null {
  const candidates = [
    firstAttr(block, ['enclosure'], 'url'),
    firstAttr(block, ['media:content'], 'url'),
    firstAttr(block, ['media:thumbnail'], 'url'),
  ];
  for (const candidate of candidates) {
    const url = toImageUrl(candidate);
    if (url) return url;
  }
  const description = firstTag(block, ['description', 'content:encoded', 'content', 'summary']);
  const img = /<img\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/i.exec(decodeXmlEntities(description));
  return toImageUrl(img?.[1]);
}

function normalizeDate(raw: string): string | null {
  const text = cleanFeedText(raw);
  if (!text) return null;
  const date = new Date(text);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function parseItemBlock(block: string, feedUrl: string): ParsedFeedItem | null {
  const sourceTag = /<source\b([^>]*)>([\s\S]*?)<\/source>/i.exec(block);
  const sourceName = sourceTag ? cleanFeedText(sourceTag[2]) : '';
  const sourceUrlMatch = sourceTag ? /\burl\s*=\s*["']([^"']+)["']/i.exec(sourceTag[1]) : null;
  const sourceUrl = sourceUrlMatch?.[1] && /^https?:\/\//i.test(sourceUrlMatch[1]) ? sourceUrlMatch[1] : null;

  let title = cleanFeedText(firstTag(block, ['title']));
  if (sourceName) {
    const suffix = ` - ${sourceName}`;
    if (title.length > suffix.length && title.toLowerCase().endsWith(suffix.toLowerCase())) {
      title = title.slice(0, -suffix.length).trim();
    }
  }
  title = title.replace(/^[A-Za-z][A-Za-z0-9 ._-]{1,24}\s*\|\s*/, '').trim();

  const link = extractLink(block, feedUrl);
  if (!title || !link) return null;
  const description = firstTag(block, ['description', 'summary']);
  const content = firstTag(block, ['content:encoded', 'content']);
  const summary = cleanFeedText(description || content);
  return {
    title,
    link,
    guid: cleanFeedText(firstTag(block, ['guid', 'id'])) || link,
    publishedAt: normalizeDate(firstTag(block, ['pubDate', 'published', 'updated', 'dc:date'])),
    summary,
    content: cleanFeedText(content),
    categories: extractCategories(block),
    imageUrl: extractImage(block),
    sourceName,
    sourceUrl,
  };
}

/** Parses RSS 2.0 / RDF / Atom XML feeds without external dependencies. */
export function parseNewsFeed(xml: string, feedUrl: string): ParsedFeed {
  const source = decodeXmlEntities(String(xml ?? ''));
  const channelMatch = /<channel\b[^>]*>([\s\S]*?)<\/channel>/i.exec(source);
  const feedTitle = cleanFeedText(firstTag(channelMatch?.[1] ?? source, ['title']));
  const isAtom = /<feed\b/i.test(source) && !/<rss\b/i.test(source);
  const itemRegex = isAtom ? /<entry\b[^>]*>([\s\S]*?)<\/entry>/gi : /<item\b[^>]*>([\s\S]*?)<\/item>/gi;
  const items: ParsedFeedItem[] = [];
  let match: RegExpExecArray | null;
  while ((match = itemRegex.exec(source)) !== null) {
    const item = parseItemBlock(match[1], feedUrl);
    if (item) items.push(item);
  }
  return { title: feedTitle, items };
}

/** Normalizes Arabic Yeh/Kaf and removes diacritics/ZWNJ before keyword matching. */
export function normalizeNewsText(input: string): string {
  return String(input ?? '')
    .replace(/[\u064A\u0649]/g, 'ی')
    .replace(/\u0643/g, 'ک')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[\u200C\u200D]/g, ' ')
    .replace(/\s+/g, ' ');
}

export function hasAutomotiveNewsSignal(text: string): boolean {
  return AUTOMOTIVE_KEYWORDS.test(normalizeNewsText(cleanFeedText(text)));
}

/** Rejects incident/crime/obituary headlines that merely mention a vehicle. */
export function isIrrelevantNewsTitle(title: string): boolean {
  return IRRELEVANT_NEWS_KEYWORDS.test(normalizeNewsText(cleanFeedText(title)));
}

/** Scores category keywords and returns the best matching news category. */
export function classifyNewsCategory(text: string, categoryHint = 'auto', title?: string): NewsCategorySlug {
  const value = normalizeNewsText(String(text ?? ''));
  const titleValue = title ? normalizeNewsText(String(title)) : '';
  let best: { slug: NewsCategorySlug; score: number } | null = null;
  for (const category of CATEGORY_KEYWORDS) {
    let score = 0;
    for (const pattern of category.patterns) {
      const flags = pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`;
      const matches = value.match(new RegExp(pattern.source, flags));
      if (matches) score += matches.length;
      if (titleValue) {
        const titleMatches = titleValue.match(new RegExp(pattern.source, flags));
        if (titleMatches) score += titleMatches.length * 3;
      }
    }
    if (score > 0 && (!best || score > best.score)) {
      best = { slug: category.slug, score };
    }
  }
  if (best) return best.slug;
  if (categoryHint && NEWS_CATEGORY_SLUGS.includes(categoryHint as NewsCategorySlug)) {
    return categoryHint as NewsCategorySlug;
  }
  return 'car_news';
}

export function buildExcerpt(text: string, maxLength = 260): string {
  const cleaned = cleanFeedText(text);
  if (cleaned.length <= maxLength) return cleaned;
  const cut = cleaned.slice(0, maxLength);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > 80 ? cut.slice(0, lastSpace) : cut).trim()}…`;
}

export function calculateNewsReadingTime(text: string): number {
  const words = cleanFeedText(text).split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 200));
}

export function buildNewsSlug(sourceSlug: string, externalKey: string): string {
  const hash = createHash('sha1').update(`${sourceSlug}:${externalKey}`).digest('hex').slice(0, 12);
  return `news-${sourceSlug.replace(/[^a-z0-9-]/gi, '').toLowerCase()}-${hash}`;
}

export function buildNewsBody(input: {
  summary: string;
  sourceName: string;
  sourceUrl: string;
}): string {
  const summary = cleanFeedText(input.summary);
  const safeUrl = /^https?:\/\//i.test(input.sourceUrl) ? input.sourceUrl : '';
  const safeName = escapeHtml(input.sourceName);
  const parts: string[] = [];
  if (summary) parts.push(`<p>${escapeHtml(summary)}</p>`);
  if (safeUrl) {
    parts.push(
      `<p>منبع خبر: <a href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer nofollow">${safeName}</a></p>`,
    );
  } else {
    parts.push(`<p>منبع خبر: ${safeName}</p>`);
  }
  return parts.join('\n');
}
