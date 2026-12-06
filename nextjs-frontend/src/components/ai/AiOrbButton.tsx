'use client';

import Link from 'next/link';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { OrbCanvas } from './OrbCanvas';

/**
 * Desktop shortcut to /ai. On mobile the same orb lives in the centre of the
 * floating bottom nav (see MobileIslandNav), so only one WebGL orb is mounted.
 */
export function AiOrbButton() {
  const isDesktop = useMediaQuery('(min-width: 768px)');
  if (!isDesktop) return null;

  return (
    <Link
      href="/ai"
      aria-label="باز کردن دستیار هوشمند"
      className="fixed bottom-20 left-6 z-30 block h-[104px] w-[104px] rounded-full outline-none transition-transform duration-300 hover:scale-[1.04] active:scale-[0.97] motion-reduce:transition-none focus-visible:ring-2 focus-visible:ring-amber focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--color-background)]"
    >
      <OrbCanvas />
    </Link>
  );
}
