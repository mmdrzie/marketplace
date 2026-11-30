import { z } from 'zod';
import { listingRepo } from '../../repositories/listing.js';
import { partsService } from '../services/partsService.js';
import { workshopService } from '../services/workshopService.js';
import { TenderRepositoryImpl } from '../infrastructure/tender/TenderRepository.impl.js';
import { ContentRepositoryImpl } from '../infrastructure/content/ContentRepository.impl.js';
import { AI_LIMITS } from './config.js';
import { sanitizeText } from './sanitize.js';
import type { AiSource, AiToolItem, AiToolName, AiToolResult, AiToolRunner } from './types.js';
import {
  searchListingsToolSchema,
  searchPartsToolSchema,
  searchTendersToolSchema,
  searchWorkshopsToolSchema,
  searchContentToolSchema,
} from '../../validation/ai.js';

/** Repo instances shared with the AI tools (no new SQL, no getDb calls). */
export const aiTenderRepo = new TenderRepositoryImpl();
export const aiContentRepo = new ContentRepositoryImpl();

const TOOL_SCHEMAS: Record<AiToolName, z.ZodTypeAny> = {
  search_listings: searchListingsToolSchema,
  search_parts: searchPartsToolSchema,
  search_workshops: searchWorkshopsToolSchema,
  search_tenders: searchTendersToolSchema,
  search_content: searchContentToolSchema,
};

export const TOOL_SOURCES: Record<AiToolName, AiSource> = {
  search_listings: 'listings',
  search_parts: 'parts',
  search_workshops: 'workshops',
  search_tenders: 'tenders',
  search_content: 'content',
};

type Row = Record<string, unknown>;

function s(row: Row, key: string, max = 200): string | undefined {
  const value = sanitizeText(row[key], max);
  return value || undefined;
}

function n(row: Row, key: string): number | undefined {
  const value = Number(row[key]);
  return Number.isFinite(value) && value > 0 ? value : undefined;
}

function cap<T>(items: T[]): T[] {
  return items.slice(0, AI_LIMITS.maxItemsPerTool);
}

function fromListing(row: Row): AiToolItem {
  const city = s(row, 'city_name', 100);
  return {
    id: String(row.id),
    type: 'listing',
    title: s(row, 'title', 160) ?? 'آگهی',
    subtitle: city ? `شهر ${city}` : s(row, 'category_name', 100),
    price: n(row, 'price'),
    city,
    url: `/listings/${encodeURIComponent(s(row, 'slug', 200) ?? String(row.id))}`,
    imageUrl: s(row, 'primary_image', 500),
    source: 'listings',
  };
}

function fromPart(row: Row): AiToolItem {
  return {
    id: String(row.id),
    type: 'part',
    title: s(row, 'name', 160) ?? 'قطعه',
    subtitle: s(row, 'part_number', 80) ?? s(row, 'oem_number', 80) ?? s(row, 'category_name', 100),
    price: n(row, 'price') ?? n(row, 'min_price'),
    url: `/parts/${encodeURIComponent(String(row.id))}`,
    imageUrl: s(row, 'images', 500),
    source: 'parts',
  };
}

function fromWorkshop(row: Row): AiToolItem {
  return {
    id: String(row.user_id ?? row.workshop_slug ?? row.workshop_name),
    type: 'workshop',
    title: s(row, 'workshop_name', 160) ?? 'تعمیرگاه',
    subtitle: s(row, 'specialty', 120),
    city: s(row, 'city', 100),
    url: `/workshops/${encodeURIComponent(s(row, 'workshop_slug', 200) ?? String(row.workshop_name ?? ''))}`,
    imageUrl: s(row, 'logo', 500),
    source: 'workshops',
  };
}

function fromContent(content: {
  id: number;
  title: string;
  slug: string;
  excerpt: string;
  coverImage: string | null;
  contentType: { slug: string };
}): AiToolItem {
  const path = content.contentType?.slug === 'news' ? 'news' : 'encyclopedia';
  return {
    id: String(content.id),
    type: 'content',
    title: sanitizeText(content.title, 160) || 'مطلب',
    subtitle: sanitizeText(content.excerpt, 160),
    url: `/${path}/${encodeURIComponent(content.slug)}`,
    imageUrl: sanitizeText(content.coverImage, 500) || undefined,
    source: 'content',
  };
}

async function searchListings(input: z.infer<typeof searchListingsToolSchema>): Promise<AiToolItem[]> {
  const result = await listingRepo.findAll({
    status: 'published',
    brand: input.brand,
    model: input.model,
    year_from: input.yearFrom ? String(input.yearFrom) : undefined,
    year_to: input.yearTo ? String(input.yearTo) : undefined,
    min_price: input.priceMin,
    max_price: input.priceMax,
    page: 1,
    perPage: 24,
  });
  const city = input.city?.trim();
  const rows = city
    ? result.data.filter((row) => s(row as unknown as Row, 'city_name', 100)?.includes(city))
    : result.data;
  return cap(rows.map((row) => fromListing(row as unknown as Row)));
}

async function searchParts(input: z.infer<typeof searchPartsToolSchema>): Promise<AiToolItem[]> {
  const queries = [input.q?.trim(), input.brand?.trim()].filter((v): v is string => Boolean(v));
  if (!queries.length) return [];
  const batches = await Promise.all(queries.map((q) => partsService.listParts({ q, limit: 24 })));
  const seen = new Set<string>();
  const items: AiToolItem[] = [];
  for (const row of batches.flat()) {
    const key = String((row as Row).id);
    if (seen.has(key)) continue;
    seen.add(key);
    items.push(fromPart(row as Row));
    if (items.length >= AI_LIMITS.maxItemsPerTool) break;
  }
  return cap(items);
}

async function searchWorkshops(input: z.infer<typeof searchWorkshopsToolSchema>): Promise<AiToolItem[]> {
  const result = await workshopService.listPublic({
    q: input.specialty,
    city: input.city,
    limit: AI_LIMITS.maxItemsPerTool,
  });
  return cap(result.rows.map((row) => fromWorkshop(row as Row)));
}

async function searchTenders(input: z.infer<typeof searchTendersToolSchema>): Promise<AiToolItem[]> {
  const tenders = await aiTenderRepo.findAll();
  const q = input.q?.trim().toLowerCase();
  const items = tenders
    .filter((t) => ((t.status as string) === 'active' || (t.status as string) === 'open') && (!q || `${t.title} ${t.description}`.toLowerCase().includes(q)))
    .slice(0, AI_LIMITS.maxItemsPerTool)
    .map((t) => ({
      id: String(t.id),
      type: 'tender' as const,
      title: sanitizeText(t.title, 160) || 'مناقصه',
      subtitle: sanitizeText(t.description, 160),
      price: t.budgetMin ?? t.budgetMax ?? undefined,
      url: `/tenders/${encodeURIComponent(String(t.id))}`,
      source: 'tenders' as const,
    }));
  return items;
}

async function searchContent(input: z.infer<typeof searchContentToolSchema>): Promise<AiToolItem[]> {
  const contents = await aiContentRepo.findAll({ search: input.q, limit: AI_LIMITS.maxItemsPerTool });
  return cap(contents.map(fromContent));
}

/** Existing-service-backed tool execution. All outputs are normalized + sanitized. */
export const defaultToolRunner: AiToolRunner = {
  async run(name: string, input: unknown): Promise<AiToolResult | null> {
    const toolName = name as AiToolName;
    const schema = TOOL_SCHEMAS[toolName];
    if (!schema) return null;
    const parsed = schema.safeParse(input ?? {});
    if (!parsed.success) return { source: TOOL_SOURCES[toolName], items: [] };

    switch (toolName) {
      case 'search_listings':
        return { source: 'listings', items: await searchListings(parsed.data as z.infer<typeof searchListingsToolSchema>) };
      case 'search_parts':
        return { source: 'parts', items: await searchParts(parsed.data as z.infer<typeof searchPartsToolSchema>) };
      case 'search_workshops':
        return { source: 'workshops', items: await searchWorkshops(parsed.data as z.infer<typeof searchWorkshopsToolSchema>) };
      case 'search_tenders':
        return { source: 'tenders', items: await searchTenders(parsed.data as z.infer<typeof searchTendersToolSchema>) };
      case 'search_content':
        return { source: 'content', items: await searchContent(parsed.data as z.infer<typeof searchContentToolSchema>) };
      default:
        return null;
    }
  },
};
