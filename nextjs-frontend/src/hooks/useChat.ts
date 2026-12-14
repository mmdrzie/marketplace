'use client';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import api from '@/lib/api';
import { queryKeys } from '@/lib/queryKeys';
import { transformConversation } from '@/lib/transformers';

function verifyPhonePath() {
  const target = window.location.pathname + window.location.search;
  return `/verify-phone?redirect=${encodeURIComponent(target)}`;
}

export function useConversations() {
  return useQuery({
    queryKey: queryKeys.conversations.all,
    queryFn: async () => {
      const res = await api.get('/conversations');
      return (res.data.data as Parameters<typeof transformConversation>[0][]).map(transformConversation);
    },
    retry: 2,
  });
}

export function useConversation(id: number) {
  return useQuery({
    queryKey: queryKeys.conversations.detail(id),
    queryFn: async () => {
      const res = await api.get(`/conversations/${id}`);
      return transformConversation(res.data.data);
    },
    enabled: !!id,
    retry: 2,
  });
}

export function useStartConversation() {
  const queryClient = useQueryClient();
  const router = useRouter();
  return useMutation({
    mutationFn: async (data: { listing_id: number; message: string }) => {
      const res = await api.post('/conversations', data);
      return transformConversation(res.data.data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.conversations.all });
    },
    onError: (err: unknown) => {
      const code = (err as { response?: { data?: { error?: { code?: string } } } })?.response?.data?.error?.code;
      if (code === 'PHONE_VERIFICATION_REQUIRED') {
        router.push(verifyPhonePath());
      }
    },
  });
}

export function useSendMessage() {
  const queryClient = useQueryClient();
  const router = useRouter();
  return useMutation({
    mutationFn: async ({
      conversationId,
      body,
      attachments,
    }: {
      conversationId: number;
      body: string;
      attachments?: Array<{ url: string; type: string; size: number }>;
    }) => {
      const res = await api.post(`/conversations/${conversationId}/messages`, {
        body,
        attachments,
      });
      return res.data.data;
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.conversations.detail(variables.conversationId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.conversations.all });
    },
    onError: (err: unknown) => {
      const code = (err as { response?: { data?: { error?: { code?: string } } } })?.response?.data?.error?.code;
      if (code === 'PHONE_VERIFICATION_REQUIRED') {
        router.push(verifyPhonePath());
      }
    },
  });
}

export function useMarkRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (conversationId: number) => {
      await api.put(`/conversations/${conversationId}/read`);
    },
    onSuccess: (_data, conversationId) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.conversations.detail(conversationId) });
    },
  });
}
