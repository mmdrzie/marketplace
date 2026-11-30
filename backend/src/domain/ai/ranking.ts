import type { AiFilter, AiSource, AiToolItem } from './types.js';

/** Internal scored item; `price` remains numeric for coverage checks. */
export type RankedItem = AiToolItem & { matchScore: number };
import { normalizeDigits } from './sanitize.js';

export interface RankingContext {
  filters: AiFilter[];
  query?: string;
}

const SOURCE_ORDER: Record<AiSource, number> = {
  listings: 0, parts: 1, workshops: 2, tenders: 3, content: 4,
};

function norm(value: unknown): string {
  return normalizeDigits(String(value ?? '')).toLowerCase().trim();
}

function tokens(value: string): string[] {
  return value.split(/[^\p{L}\p{N}]+/u).filter((t) => t.length > 1);
}

function filterValue(filters: AiFilter[], key: string): string | undefined {
  return filters.find((f) => f.key === key)?.value;
}

function coverage(item: AiToolItem, filters: AiFilter[]): number {
  let score = 0;
  const haystack = norm(`${item.title} ${item.subtitle ?? ''}`);
  const city = filterValue(filters, 'city');
  if (city && (norm(item.city).includes(norm(city)) || haystack.includes(norm(city)))) score += 12;
  const brand = filterValue(filters, 'brand');
  if (brand && (norm(item.brand).includes(norm(brand)) || haystack.includes(norm(brand)))) score += 12;
  const model = filterValue(filters, 'model');
  if (model && (norm(item.model).includes(norm(model)) || haystack.includes(norm(model)))) score += 8;
  const from = Number(filterValue(filters, 'yearFrom') ?? 0);
  const to = Number(filterValue(filters, 'yearTo') ?? 0);
  if ((from || to) && item.year) {
    if ((!from || item.year >= from) && (!to || item.year <= to)) score += 8;
  }
  const priceMin = Number(filterValue(filters, 'priceMin') ?? 0);
  const priceMax = Number(filterValue(filters, 'priceMax') ?? 0);
  if ((priceMin || priceMax) && item.price !== undefined) {
    if ((!priceMin || item.price >= priceMin) && (!priceMax || item.price <= priceMax)) score += 10;
  }
  return Math.min(50, score);
}

function relevance(item: AiToolItem, query: string): number {
  const terms = tokens(norm(query));
  if (!terms.length) return 0;
  const haystack = norm(`${item.title} ${item.subtitle ?? ''} ${item.city ?? ''}`);
  const hits = terms.filter((t) => haystack.includes(t)).length;
  return Math.min(50, Math.round((hits / terms.length) * 50));
}

export function scoreItem(item: AiToolItem, context: RankingContext): number {
  const raw = relevance(item, context.query ?? '') + coverage(item, context.filters);
  return Math.max(0, Math.min(100, raw));
}

/**
 * Pure, deterministic ranker: tool relevance + filter coverage, clamped 0-100.
 * Equal scores keep a stable order (source, id, then title) so SSE output is
 * reproducible for the same input.
 */
export function rankItems(items: AiToolItem[], context: RankingContext): RankedItem[] {
  return items
    .map((item) => ({ ...item, matchScore: scoreItem(item, context) }))
    .sort((a, b) => {
      if (b.matchScore !== a.matchScore) return b.matchScore - a.matchScore;
      const bySource = SOURCE_ORDER[a.source] - SOURCE_ORDER[b.source];
      if (bySource) return bySource;
      if (a.id !== b.id) return a.id < b.id ? -1 : 1;
      return a.title < b.title ? -1 : a.title > b.title ? 1 : 0;
    });
}

/** Drop duplicate items across tool rounds (same source + id). */
export function dedupeItems(items: AiToolItem[]): AiToolItem[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = `${item.source}:${item.id}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
