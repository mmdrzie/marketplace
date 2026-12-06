'use client';

import { useEffect, useRef } from 'react';
import { OrbEngine } from '@/lib/orb/orbEngine';
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion';
import { cn } from '@/lib/utils';

/**
 * A live, idle-only instance of the AI orb on a transparent canvas.
 *
 * The real OrbEngine is used unchanged; only the idle state is driven.
 * If WebGL is unavailable the surrounding link is hidden via `hidden`
 * (no React state) so no empty button is left in the page.
 */
export function OrbCanvas({ className }: { className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<OrbEngine | null>(null);
  const reducedMotion = usePrefersReducedMotion();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let engine: OrbEngine | null = null;
    try {
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      engine = new OrbEngine(canvas);
      engineRef.current = engine;
      engine.set({ state: 'idle', level: 0, typing: false, detail: 1, reduced });
      const link = canvas.closest('a');
      if (link) link.hidden = false;
    } catch {
      engineRef.current = null;
      const link = canvas.closest('a');
      if (link) link.hidden = true;
    }
    return () => {
      engine?.dispose();
      if (engineRef.current === engine) engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    engineRef.current?.set({ reduced: reducedMotion });
  }, [reducedMotion]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={cn('pointer-events-none block h-full w-full rounded-full', className)}
    />
  );
}
