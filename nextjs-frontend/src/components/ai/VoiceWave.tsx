'use client';

import { useEffect, useRef } from 'react';
import { cn } from '@/lib/utils';

const BAR_COUNT = 24;

export interface VoiceWaveProps {
  /** Real analyser level, 0..1. */
  level: number;
  active?: boolean;
  reducedMotion?: boolean;
  className?: string;
}

/**
 * Draws bars from a short history of real analyser levels.
 * Reduced motion freezes the bars instead of animating them.
 */
export function VoiceWave({
  level,
  active = true,
  reducedMotion = false,
  className,
}: VoiceWaveProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const historyRef = useRef<number[]>([]);
  const frozenRef = useRef(false);
  const lastActiveRef = useRef<boolean | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const clamped = Math.min(1, Math.max(0, Number.isFinite(level) ? level : 0));

    if (reducedMotion) {
      if (frozenRef.current && lastActiveRef.current === active) return;
      historyRef.current = Array.from(
        { length: BAR_COUNT },
        () => (active ? clamped * 0.85 : 0.1),
      );
      frozenRef.current = true;
    } else {
      frozenRef.current = false;
      historyRef.current.push(active ? clamped : 0.1);
      if (historyRef.current.length > BAR_COUNT) historyRef.current.shift();
    }
    lastActiveRef.current = active;

    const rect = canvas.getBoundingClientRect();
    const width = rect.width || 112;
    const height = rect.height || 32;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const pixelWidth = Math.max(1, Math.round(width * dpr));
    const pixelHeight = Math.max(1, Math.round(height * dpr));
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = getComputedStyle(canvas).color || '#b45309';

    const barWidth = Math.max(2, width / (BAR_COUNT * 1.9));
    const gap = (width - barWidth * BAR_COUNT) / Math.max(1, BAR_COUNT - 1);

    for (let i = 0; i < BAR_COUNT; i += 1) {
      const value = historyRef.current[i] ?? 0.1;
      const barHeight = Math.max(2, value * height * 0.9);
      // RTL: the newest bar is at the right edge.
      const x = width - (i + 1) * barWidth - i * gap;
      const y = (height - barHeight) / 2;
      ctx.fillRect(x, y, barWidth, barHeight);
    }
  }, [level, active, reducedMotion]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={cn('h-8 w-28 text-amber-bright', className)}
    />
  );
}

export default VoiceWave;
