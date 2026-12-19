'use client';

import { useEffect, useState } from 'react';
import { useTheme } from 'next-themes';
import { LiquidMetal } from '@paper-design/shaders-react';
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion';
import { cn } from '@/lib/utils';

export interface ChromeShaderSurfaceProps {
  className?: string;
  /**
   * Expand the shader beyond its parent, in px. LiquidMetal fades to
   * `colorBack` within ~250 physical px of the canvas edge; small controls
   * need overscan so their visible area sits in the metallic center.
   */
  inset?: string;
  maxPixelCount?: number;
  speed?: number;
}

/**
 * The real Paper Shaders LiquidMetal material on a single surface.
 * The parent must be relative + overflow-hidden; content sits above it.
 * The parent's CSS chrome material is the fallback for reduced motion,
 * non-chrome themes, and browsers without WebGL2.
 */
export function ChromeShaderSurface({
  className,
  inset,
  maxPixelCount = 500_000,
  speed = 1,
}: ChromeShaderSurfaceProps) {
  const { resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  const [webgl2, setWebgl2] = useState(false);
  const reducedMotion = usePrefersReducedMotion();

  useEffect(() => {
    const timer = window.setTimeout(() => setMounted(true), 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    let cancelled = false;

    if (!mounted || resolvedTheme !== 'chrome' || reducedMotion) {
      const timer = window.setTimeout(() => {
        if (!cancelled) setWebgl2(false);
      }, 0);
      return () => {
        cancelled = true;
        window.clearTimeout(timer);
      };
    }

    let gl: WebGL2RenderingContext | null = null;
    try {
      const canvas = document.createElement('canvas');
      gl = canvas.getContext('webgl2');
    } catch {
      gl = null;
    }

    const timer = window.setTimeout(() => {
      if (!cancelled) setWebgl2(Boolean(gl));
    }, 0);
    gl?.getExtension('WEBGL_lose_context')?.loseContext();

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [mounted, reducedMotion, resolvedTheme]);

  const showShader = mounted && resolvedTheme === 'chrome' && webgl2 && !reducedMotion;

  return (
    <div
      aria-hidden="true"
      className={cn(
        'chrome-shader-surface pointer-events-none absolute inset-0 overflow-hidden',
        className,
      )}
      style={inset ? { inset } : undefined}
    >
      {showShader ? (
        <LiquidMetal
          colorBack="#aaaaac"
          colorTint="#ffffff"
          speed={speed}
          scale={0.6}
          repetition={2}
          contour={0.4}
          distortion={0.07}
          softness={0.1}
          angle={70}
          shiftRed={0.3}
          shiftBlue={0.3}
          rotation={0}
          offsetX={0}
          offsetY={0}
          shape="none"
          fit="cover"
          minPixelRatio={1}
          maxPixelCount={maxPixelCount}
          className="h-full w-full"
        />
      ) : null}
    </div>
  );
}
