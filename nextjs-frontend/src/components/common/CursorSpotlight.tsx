'use client';

import { useEffect } from 'react';
import { m, useMotionValue } from 'framer-motion';

/**
 * Ambient spotlight that follows the pointer — the same halo the home page
 * has. Rendered globally by ClientEffects; only motion values update, so the
 * page never re-renders while the mouse moves.
 */
export function CursorSpotlight() {
  const x = useMotionValue(-9999);
  const y = useMotionValue(-9999);

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      x.set(e.clientX);
      y.set(e.clientY);
    };
    window.addEventListener('mousemove', onMove, { passive: true });
    return () => window.removeEventListener('mousemove', onMove);
  }, [x, y]);

  return (
    <m.div
      aria-hidden="true"
      className="pointer-events-none fixed -top-[300px] -left-[300px] z-0 h-[600px] w-[600px] rounded-full bg-primary/[0.07] blur-[100px] will-change-transform"
      style={{ x, y }}
    />
  );
}
