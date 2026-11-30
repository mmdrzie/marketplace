'use client';

import { useTheme } from 'next-themes';
import { useEffect, useState } from 'react';
import { useThemeTransition } from '@/hooks/useThemeTransition';

export function ThemeToggle() {
  const { resolvedTheme } = useTheme();
  const toggleTheme = useThemeTransition();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setMounted(true), 0);
    return () => clearTimeout(t);
  }, []);

  if (!mounted) {
    return <div className="w-9 h-9 rounded-lg bg-surface-3" aria-hidden="true" />;
  }

  const isDark = resolvedTheme === 'dark';

  return (
    <button
      onClick={toggleTheme}
      className="btn btn-ghost btn-sm"
      title={isDark ? 'حالت روز' : 'حالت شب'}
      aria-label={isDark ? 'تغییر به حالت روز' : 'تغییر به حالت شب'}
    >
      <div className="relative w-5 h-5 transition-transform duration-500">
        {isDark ? (
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            className="w-5 h-5 text-warning rotate-0 scale-100 transition-all duration-300"
          >
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
          </svg>
        ) : (
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            className="w-5 h-5 text-accent-blue rotate-90 scale-100 transition-all duration-300"
          >
            <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
          </svg>
        )}
      </div>
    </button>
  );
}
