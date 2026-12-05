import type { Content, ContentCategory, ContentTag, ContentType } from '@/types/content';

export type ArticleFamily = 'news' | 'knowledge';
export type HubSection = 'all' | ArticleFamily;

export interface HubFilters {
  section: HubSection;
  type?: string;
  category?: string;
  categoryId?: number;
  tag?: string;
  q?: string;
}

export type SearchParamsLike = Record<string, string | string[] | undefined>;

export const KNOWLEDGE_TYPE_SLUGS = [
  'guide',
  'how_to',
  'maintenance',
  'glossary',
  'tech_spec',
  'review',
  'comparison',
  'buying_guide',
  'faq',
] as const;

const KNOWLEDGE_TYPES = new Set<string>(KNOWLEDGE_TYPE_SLUGS);

export interface CategoryWithCount extends ContentCategory {
  count: number;
}

export interface TypeWithCount extends ContentType {
  count: number;
}

export interface TagWithCount extends ContentTag {
  count: number;
}

function firstString(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

function clean(value: string | string[] | undefined): string | undefined {
  const raw = firstString(value);
  if (!raw) return undefined;
  const trimmed = raw.trim();
  return trimmed || undefined;
}

export function getArticleFamily(content: Content): ArticleFamily {
  return content.contentType.slug === 'news' ? 'news' : 'knowledge';
}

export function isNewsContent(content: Content): boolean {
  return getArticleFamily(content) === 'news';
}

export function isKnowledgeContent(content: Content): boolean {
  return getArticleFamily(content) === 'knowledge';
}

export function getContentHref(content: Content): string {
  return `/articles/${content.slug}`;
}

/**
 * Cards never render the article body. Dropping it keeps the RSC payload small
 * when a card is rendered through a client boundary.
 */
export function toCardContent(content: Content): Content {
  return content.body ? { ...content, body: '' } : content;
}

export function normalizeHubFilters(searchParams: SearchParamsLike): HubFilters {
  const sectionValue = clean(searchParams.section);
  const section: HubSection =
    sectionValue === 'news' || sectionValue === 'knowledge' ? sectionValue : 'all';

  const categoryIdValue = clean(searchParams.categoryId);
  const categoryId = categoryIdValue ? Number.parseInt(categoryIdValue, 10) : undefined;

  return {
    section,
    type: clean(searchParams.type),
    category: clean(searchParams.category),
    categoryId: Number.isFinite(categoryId) && (categoryId ?? 0) > 0 ? categoryId : undefined,
    tag: clean(searchParams.tag),
    q: clean(searchParams.q)?.slice(0, 80),
  };
}

export function buildArticlesHref(filters: Partial<HubFilters> = {}): string {
  const params = new URLSearchParams();
  if (filters.section && filters.section !== 'all') params.set('section', filters.section);
  if (filters.type) params.set('type', filters.type);
  if (filters.category) params.set('category', filters.category);
  if (filters.categoryId) params.set('categoryId', String(filters.categoryId));
  if (filters.tag) params.set('tag', filters.tag);
  if (filters.q) params.set('q', filters.q);

  const query = params.toString();
  return query ? `/articles?${query}` : '/articles';
}

function normalizeSearch(value: string): string {
  return value
    .replace(/\u200c/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLocaleLowerCase('fa');
}

function matchesQuery(content: Content, query: string): boolean {
  const needle = normalizeSearch(query);
  if (!needle) return true;

  const haystack = normalizeSearch(
    [content.title, content.excerpt, ...content.tags.map((tag) => tag.label)].join(' '),
  );
  return haystack.includes(needle);
}

export function filterArticles(contents: Content[], filters: HubFilters): Content[] {
  let items = contents;

  if (filters.section !== 'all') {
    items = items.filter((content) => getArticleFamily(content) === filters.section);
  }
  if (filters.type) {
    items = items.filter((content) => content.contentType.slug === filters.type);
  }
  if (filters.category) {
    items = items.filter((content) => content.category?.slug === filters.category);
  }
  if (filters.categoryId) {
    items = items.filter(
      (content) => String(content.category?.id) === String(filters.categoryId),
    );
  }
  if (filters.tag) {
    items = items.filter((content) => content.tags.some((tag) => tag.slug === filters.tag));
  }
  if (filters.q) {
    items = items.filter((content) => matchesQuery(content, filters.q!));
  }

  return items;
}

export function sortArticles(contents: Content[]): Content[] {
  return [...contents].sort((a, b) => {
    if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
    const aDate = a.publishedAt ? new Date(a.publishedAt).getTime() : 0;
    const bDate = b.publishedAt ? new Date(b.publishedAt).getTime() : 0;
    return bDate - aDate;
  });
}

export function pickLeadArticle(contents: Content[]): Content | undefined {
  const sorted = sortArticles(contents);
  return sorted.find((content) => content.isPinned) ?? sorted[0];
}

export function countByFamily(contents: Content[]): Record<HubSection, number> {
  let news = 0;
  let knowledge = 0;

  for (const content of contents) {
    if (isNewsContent(content)) news += 1;
    else knowledge += 1;
  }

  return { all: news + knowledge, news, knowledge };
}

export function getCategoryBuckets(
  categories: ContentCategory[],
  contents: Content[],
  family: ArticleFamily,
): CategoryWithCount[] {
  const counts = new Map<string, number>();
  for (const content of contents) {
    if (getArticleFamily(content) !== family) continue;
    const slug = content.category?.slug;
    if (!slug) continue;
    counts.set(slug, (counts.get(slug) ?? 0) + 1);
  }

  return categories
    .filter((category) => {
      const belongsToFamily =
        family === 'knowledge' ? category.parentId !== null : category.parentId === null;
      return belongsToFamily && category.slug !== 'knowledge' && (counts.get(category.slug) ?? 0) > 0;
    })
    .map((category) => ({ ...category, count: counts.get(category.slug) ?? 0 }))
    .sort((a, b) => b.count - a.count || a.title.localeCompare(b.title, 'fa'));
}

export function getTypeBuckets(
  types: ContentType[],
  contents: Content[],
  family: ArticleFamily = 'knowledge',
): TypeWithCount[] {
  const counts = new Map<string, number>();
  for (const content of contents) {
    if (getArticleFamily(content) !== family) continue;
    const slug = content.contentType.slug;
    counts.set(slug, (counts.get(slug) ?? 0) + 1);
  }

  return types
    .filter((type) => {
      if (family === 'news') return type.slug === 'news';
      return KNOWLEDGE_TYPES.has(type.slug);
    })
    .map((type) => ({ ...type, count: counts.get(type.slug) ?? 0 }))
    .filter((type) => type.count > 0)
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'fa'));
}

export function getTopTags(contents: Content[], limit = 12): TagWithCount[] {
  const map = new Map<string, TagWithCount>();

  for (const content of contents) {
    for (const tag of content.tags) {
      const current = map.get(tag.slug);
      if (current) current.count += 1;
      else map.set(tag.slug, { ...tag, count: 1 });
    }
  }

  return [...map.values()]
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'fa'))
    .slice(0, limit);
}

export function getNewestDate(contents: Content[]): string | null {
  let newest: number | null = null;

  for (const content of contents) {
    const value = content.publishedAt ?? content.updatedAt ?? content.createdAt;
    const time = new Date(value).getTime();
    if (!Number.isFinite(time)) continue;
    if (newest === null || time > newest) newest = time;
  }

  return newest === null ? null : new Date(newest).toISOString();
}

export function hasActiveFilters(filters: HubFilters): boolean {
  return Boolean(filters.type || filters.category || filters.categoryId || filters.tag || filters.q);
}
