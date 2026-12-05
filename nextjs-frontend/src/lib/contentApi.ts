import { cache } from 'react';
import type { Content, ContentCategory, ContentType } from '@/types/content';

const BASE_URL = process.env.NEXT_PUBLIC_API_URL || '';
const REVALIDATE_SECONDS = 60;

type ApiEnvelope<T> = { data: T };

async function fetchJson<T>(path: string, revalidate = REVALIDATE_SECONDS): Promise<T | null> {
  if (!BASE_URL) return null;

  try {
    const res = await fetch(`${BASE_URL}/api/v1${path}`, {
      headers: { Accept: 'application/json' },
      next: { revalidate },
    });
    if (!res.ok) return null;
    const json = (await res.json()) as ApiEnvelope<T>;
    return json.data ?? null;
  } catch {
    return null;
  }
}

/**
 * All published content for the content hub.
 * Returns null when the API is unavailable so the page can render a real error state.
 */
export const getArticles = cache(async (): Promise<Content[] | null> => {
  return fetchJson<Content[]>('/v2/contents?status=published');
});

export const getArticle = cache(async (slug: string): Promise<Content | null> => {
  if (!slug) return null;
  return fetchJson<Content>(`/v2/contents/${encodeURIComponent(slug)}`);
});

export const getRelatedArticles = cache(async (id: number): Promise<Content[]> => {
  return (await fetchJson<Content[]>(`/v2/contents/${id}/related`)) ?? [];
});

export const getContentTypes = cache(async (): Promise<ContentType[]> => {
  return (await fetchJson<ContentType[]>('/v2/contents/types', 300)) ?? [];
});

export const getContentCategories = cache(async (): Promise<ContentCategory[]> => {
  return (await fetchJson<ContentCategory[]>('/v2/contents/categories', 300)) ?? [];
});
