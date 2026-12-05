'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import api from '@/lib/api';
import type {
  DecisionMeta,
  ImportInput,
  ImportQuote,
  MarketOverview,
  MatchInput,
  MatchResult,
  TcoResult,
  ValuationInput,
  ValuationResult,
} from '@/types/decision';

export function useDecisionMeta(initialData?: DecisionMeta) {
  return useQuery({
    queryKey: ['decision', 'meta'],
    queryFn: async () => {
      const res = await api.get('/decision/meta');
      return res.data.data as DecisionMeta;
    },
    initialData,
    initialDataUpdatedAt: initialData ? new Date(initialData.generatedAt).getTime() : 0,
    staleTime: 60_000,
  });
}

export function useMarketOverview(
  params: { category?: string; province?: string; range: number },
  initialData?: MarketOverview,
) {
  const initialMatches =
    initialData &&
    initialData.scope.category === (params.category ?? null) &&
    initialData.scope.province === (params.province ?? null) &&
    initialData.scope.range === params.range;
  return useQuery({
    queryKey: ['decision', 'market', params.category ?? 'all', params.province ?? 'all', params.range],
    queryFn: async () => {
      const res = await api.get('/decision/market', { params });
      return res.data.data as MarketOverview;
    },
    initialData: initialMatches ? initialData : undefined,
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });
}

export function useValuation(input: ValuationInput | null) {
  return useQuery({
    queryKey: ['decision', 'valuation', input],
    queryFn: async () => {
      const res = await api.post('/decision/valuation', input);
      return res.data.data as ValuationResult;
    },
    enabled: Boolean(input?.modelId),
    staleTime: 120_000,
  });
}

export function useMatches(input: MatchInput) {
  return useQuery({
    queryKey: ['decision', 'match', input],
    queryFn: async () => {
      const res = await api.post('/decision/match', input);
      return res.data.data as MatchResult;
    },
    staleTime: 60_000,
  });
}

export function useImportQuote(input: ImportInput) {
  return useQuery({
    queryKey: ['decision', 'import', input],
    queryFn: async () => {
      const res = await api.post('/decision/imports/quote', input);
      return res.data.data as ImportQuote;
    },
    placeholderData: keepPreviousData,
    staleTime: 3_600_000,
  });
}

export function useTco(input: {
  priceToman: number;
  modelId?: number;
  annualKm?: number;
  years?: number;
} | null) {
  return useQuery({
    queryKey: ['decision', 'tco', input],
    queryFn: async () => {
      const res = await api.post('/decision/tco', input);
      return res.data.data as TcoResult;
    },
    enabled: Boolean(input && input.priceToman > 0),
    staleTime: 300_000,
  });
}
