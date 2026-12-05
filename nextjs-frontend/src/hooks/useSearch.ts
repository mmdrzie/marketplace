'use client';

import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import api from '@/lib/api';
import { queryKeys } from '@/lib/queryKeys';
import type { Listing } from '@/types';

interface SearchMeta {
  current_page: number;
  last_page: number;
  per_page: number;
  total: number;
}

interface SearchResponse {
  success: boolean;
  data: Listing[];
  meta: SearchMeta;
}

export function useSearch(params: Record<string, unknown>) {
  const hasQuery = !!params.q;
  return useQuery({
    queryKey: queryKeys.search.results(params),
    queryFn: async () => {
      const res = await api.get(hasQuery ? '/search' : '/listings', { params });
      return res.data;
    },
    staleTime: 30000,
    retry: 2,
  });
}

/**
 * Infinite search used by the search page: the next page is derived from the
 * API meta and the previous result set stays visible while a new filter set
 * is loading.
 */
export function useSearchInfinite(params: Record<string, unknown>) {
  const hasQuery = !!params.q;
  return useInfiniteQuery({
    queryKey: [...queryKeys.search.results(params), 'infinite'] as const,
    queryFn: async ({ pageParam }) => {
      const res = await api.get<SearchResponse>(hasQuery ? '/search' : '/listings', {
        params: { ...params, page: pageParam },
      });
      return res.data;
    },
    initialPageParam: 1,
    getNextPageParam: (lastPage) => {
      const meta = lastPage?.meta;
      if (!meta) return undefined;
      return meta.current_page < meta.last_page ? meta.current_page + 1 : undefined;
    },
    placeholderData: keepPreviousData,
    staleTime: 30000,
    retry: 2,
  });
}
