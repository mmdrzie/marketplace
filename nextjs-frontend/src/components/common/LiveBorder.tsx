'use client';

import { cn } from '@/lib/utils';

interface LiveBorderProps {
  /** Show the animated border. */
  active?: boolean;
  /** Radius of the surface this border wraps (Tailwind rounded-2xl = 16). */
  radius?: number;
  /** Seconds for one full rotation. */
  speed?: number;
  className?: string;
}

/**
 * The same animated conic border used by the AI chat input. The mask keeps
 * the light strictly on a 1.5px ring so it follows the rounded corners
 * instead of painting a rectangular glow behind them.
 */
export function LiveBorder({ active = true, radius = 16, speed = 7, className }: LiveBorderProps) {
  if (!active) return null;

  return (
    <div
      className={cn('pointer-events-none absolute -inset-[1.5px] overflow-hidden', className)}
      style={{
        borderRadius: radius + 1.5,
        padding: '1.5px',
        WebkitMask: 'linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)',
        WebkitMaskComposite: 'xor',
        mask: 'linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)',
        maskComposite: 'exclude',
      }}
      aria-hidden="true"
    >
      <div
        className="absolute inset-0 animate-spin motion-reduce:animate-none"
        style={{
          animationDuration: `${speed}s`,
          background:
            'conic-gradient(from 0deg, transparent 0deg, var(--color-primary) 55deg, transparent 120deg, transparent 240deg, var(--color-primary) 295deg, transparent 360deg)',
        }}
      />
    </div>
  );
}
