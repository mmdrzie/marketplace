'use client';

import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';

/**
 * Production-safe chat freshness fallback.
 *
 * Supabase Realtime broadcasts were unauthenticated (public channels) and the
 * browser should never hold a Supabase secret key. Poll the API while a
 * conversation is open instead; the interval is deliberately modest and stops
 * as soon as the screen unmounts.
 */
export function useConversationRealtime(conversationId: number | null) {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!conversationId) return;
    const interval = window.setInterval(() => {
      queryClient.invalidateQueries({ queryKey: ['conversation', conversationId] });
      queryClient.invalidateQueries({ queryKey: ['conversations'] });
    }, 5000);
    return () => window.clearInterval(interval);
  }, [conversationId, queryClient]);
}
