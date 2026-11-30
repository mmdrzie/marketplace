'use client';

import { useCallback, type MouseEvent } from 'react';
import { flushSync } from 'react-dom';
import { useTheme } from 'next-themes';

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
  const { resolvedTheme, setTheme } = useTheme();

  return useCallback(
    (event?: MouseEvent<HTMLElement>) => {
      const root = document.documentElement;
      const doc = document as ViewTransitionDocument;
      const next = resolvedTheme === 'dark' ? 'light' : 'dark';

      // next-themes writes the class in a passive effect, so apply it here too
      // to guarantee the DOM is updated before the view-transition snapshot.
      const apply = () => {
        root.classList.toggle('dark', next === 'dark');
        root.style.colorScheme = next;
        flushSync(() => setTheme(next));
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

      const rect = event?.currentTarget?.getBoundingClientRect?.();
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
    [resolvedTheme, setTheme],
  );
}
