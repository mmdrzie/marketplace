'use client';

import { useCallback } from 'react';
import { flushSync } from 'react-dom';
import { useTheme } from 'next-themes';
import { isDarkTheme, type ThemePreference } from '@/lib/theme';

type ViewTransitionDocument = Document & {
  startViewTransition?: (callback: () => void) => { finished: Promise<void> };
};

let fallbackTimer: ReturnType<typeof setTimeout> | undefined;

/**
 * Smooth theme switching: a CSS-variable transition everywhere, upgraded to a
 * native view-transition circle reveal from the pressed control when available.
 * Honours prefers-reduced-motion by applying the theme instantly.
 */
export function useThemeTransition() {
  const { resolvedTheme, systemTheme, setTheme } = useTheme();

  return useCallback(
    (nextTheme: ThemePreference, origin?: HTMLElement | null) => {
      const root = document.documentElement;
      const doc = document as ViewTransitionDocument;
      const resolvedNext = nextTheme === 'system' ? systemTheme ?? resolvedTheme ?? 'light' : nextTheme;
      const dark = isDarkTheme(resolvedNext);

      // next-themes writes the class in a passive effect, so apply it here too
      // to guarantee the DOM is updated before the view-transition snapshot.
      const apply = () => {
        root.classList.remove('light', 'dark', 'chrome');
        root.classList.add(resolvedNext);
        root.style.colorScheme = dark ? 'dark' : 'light';
        flushSync(() => setTheme(nextTheme));
      };

      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (reduce) {
        apply();
        return;
      }

      if (!doc.startViewTransition) {
        if (fallbackTimer) clearTimeout(fallbackTimer);
        root.classList.add('theme-transitioning');
        apply();
        // Keep the color transition class alive until the 600ms transition ends.
        fallbackTimer = setTimeout(() => {
          root.classList.remove('theme-transitioning');
          fallbackTimer = undefined;
        }, 700);
        return;
      }

      const rect = origin?.getBoundingClientRect?.();
      const x = rect ? rect.left + rect.width / 2 : window.innerWidth / 2;
      const y = rect ? rect.top + rect.height / 2 : window.innerHeight / 2;
      const radius = Math.hypot(
        Math.max(x, window.innerWidth - x),
        Math.max(y, window.innerHeight - y),
      );

      root.style.setProperty('--theme-x', `${x}px`);
      root.style.setProperty('--theme-y', `${y}px`);
      root.style.setProperty('--theme-radius', `${radius}px`);
      root.dataset.themeReveal = 'true';

      doc.startViewTransition(apply).finished.finally(() => {
        delete root.dataset.themeReveal;
        root.style.removeProperty('--theme-x');
        root.style.removeProperty('--theme-y');
        root.style.removeProperty('--theme-radius');
      });
    },
    [resolvedTheme, setTheme, systemTheme],
  );
}
