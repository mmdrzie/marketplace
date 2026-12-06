'use client';

import { useCallback, useSyncExternalStore } from 'react';

/**
 * Hydration-safe media query hook. The server snapshot is `false`, so the
 * desktop-only orb is not rendered until the client knows the viewport.
 */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onStoreChange: () => void) => {
      const media = window.matchMedia(query);
      media.addEventListener('change', onStoreChange);
      return () => media.removeEventListener('change', onStoreChange);
    },
    [query],
  );

  const getSnapshot = useCallback(() => window.matchMedia(query).matches, [query]);

  return useSyncExternalStore(subscribe, getSnapshot, () => false);
}
