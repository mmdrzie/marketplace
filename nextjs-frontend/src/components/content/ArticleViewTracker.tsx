'use client';

import { useEffect } from 'react';
import api from '@/lib/api';

export function ArticleViewTracker({ contentId }: { contentId: number }) {
  useEffect(() => {
    const key = `article-view:${contentId}`;

    try {
      if (window.sessionStorage.getItem(key)) return;
      window.sessionStorage.setItem(key, '1');
    } catch {
      // sessionStorage may be unavailable in private mode; still record one view.
    }

    api.post(`/v2/contents/${contentId}/views`).catch(() => {
      // View counting is non-critical and must never break reading.
    });
  }, [contentId]);

  return null;
}
