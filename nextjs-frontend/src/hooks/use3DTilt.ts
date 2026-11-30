'use client';

import { useEffect, useRef, useCallback } from 'react';

interface TiltOptions {
  maxTilt?: number;
  spotlightSize?: number;
  lerp?: number;
  spotlightLerp?: number;
}

const FRAME_MS = 16.67;

export function use3DTilt(options: TiltOptions = {}) {
  const {
    maxTilt = 8,
    spotlightSize = 280,
    lerp = 0.06,
    spotlightLerp = 0.08,
  } = options;

  const elementRef = useRef<HTMLDivElement>(null);
  const rotX = useRef(0);
  const rotY = useRef(0);
  const currentX = useRef(0);
  const currentY = useRef(0);
  const spotX = useRef(0);
  const spotY = useRef(0);
  const currentSX = useRef(0);
  const currentSY = useRef(0);
  const isHovering = useRef(false);
  const rafId = useRef<number | null>(null);
  const lastTime = useRef(0);
  // Self-scheduling through a ref keeps the loop interruptible without
  // referencing `animate` from inside its own initialiser.
  const tick = useRef<(now: number) => void>(() => {});

  const animate = useCallback((now: number) => {
    const el = elementRef.current;
    if (!el) return;

    const dt = lastTime.current ? Math.min(now - lastTime.current, 64) : FRAME_MS;
    lastTime.current = now;
    // Normalised lerp: identical easing regardless of refresh rate.
    const tiltT = 1 - Math.pow(1 - lerp, dt / FRAME_MS);
    const spotT = 1 - Math.pow(1 - spotlightLerp, dt / FRAME_MS);

    currentX.current += (rotX.current - currentX.current) * tiltT;
    currentY.current += (rotY.current - currentY.current) * tiltT;
    currentSX.current += (spotX.current - currentSX.current) * spotT;
    currentSY.current += (spotY.current - currentSY.current) * spotT;

    // One write surface per frame: CSS variables on the element itself.
    // Inner/spotlight consume them via the templates installed on mount,
    // so there is no querySelector or style.background rewrite in the loop.
    el.style.setProperty('--x', `${currentX.current.toFixed(2)}deg`);
    el.style.setProperty('--y', `${currentY.current.toFixed(2)}deg`);
    el.style.setProperty('--spot-x', `${currentSX.current.toFixed(1)}px`);
    el.style.setProperty('--spot-y', `${currentSY.current.toFixed(1)}px`);

    const settled =
      Math.abs(currentX.current - rotX.current) < 0.02 &&
      Math.abs(currentY.current - rotY.current) < 0.02 &&
      Math.abs(currentSX.current - spotX.current) < 0.5 &&
      Math.abs(currentSY.current - spotY.current) < 0.5;

    if (isHovering.current || !settled) {
      rafId.current = requestAnimationFrame((time) => tick.current(time));
    } else {
      rafId.current = null;
      lastTime.current = 0;
    }
  }, [lerp, spotlightLerp]);

  useEffect(() => {
    tick.current = animate;
  }, [animate]);

  useEffect(() => {
    const el = elementRef.current;
    if (!el) return;

    // Tilt follows any pointer (mouse/pen/touch); only reduced motion opts out.
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const inner = el.querySelector<HTMLElement>('.glass-3d__inner');
    const spotlight = el.querySelector<HTMLElement>('.glass-3d__spotlight');
    if (!inner) return;

    // Install the variable-driven templates once — descendants inherit --x/--y.
    inner.style.transform = 'rotateX(var(--x, 0deg)) rotateY(var(--y, 0deg))';
    if (spotlight) {
      spotlight.style.setProperty('--spotlight-size', `${spotlightSize}px`);
      spotlight.style.background =
        'radial-gradient(var(--spotlight-size) circle at var(--spot-x, -999px) var(--spot-y, -999px), color-mix(in srgb, var(--color-primary) 25%, transparent), transparent 75%)';
    }

    const ensureLoop = () => {
      if (rafId.current !== null) return;
      lastTime.current = 0;
      rafId.current = requestAnimationFrame(animate);
    };

    const handleEnter = () => {
      isHovering.current = true;
      ensureLoop();
    };

    const handleLeave = () => {
      isHovering.current = false;
      rotX.current = 0;
      rotY.current = 0;
      spotX.current = 0;
      spotY.current = 0;
      ensureLoop();
    };

    const handleMove = (e: PointerEvent) => {
      const rect = el.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const cx = rect.width / 2;
      const cy = rect.height / 2;

      rotY.current = ((x - cx) / cx) * maxTilt;
      rotX.current = -((y - cy) / cy) * maxTilt;
      spotX.current = x;
      spotY.current = y;
      ensureLoop();
    };

    el.addEventListener('pointerenter', handleEnter);
    el.addEventListener('pointerleave', handleLeave);
    el.addEventListener('pointermove', handleMove);

    return () => {
      el.removeEventListener('pointerenter', handleEnter);
      el.removeEventListener('pointerleave', handleLeave);
      el.removeEventListener('pointermove', handleMove);
      if (rafId.current !== null) cancelAnimationFrame(rafId.current);
      rafId.current = null;
      lastTime.current = 0;
      inner.style.transform = '';
      spotlight?.style.removeProperty('--spotlight-size');
      if (spotlight) spotlight.style.background = '';
      el.style.removeProperty('--x');
      el.style.removeProperty('--y');
      el.style.removeProperty('--spot-x');
      el.style.removeProperty('--spot-y');
    };
  }, [animate, maxTilt, spotlightSize]);

  return elementRef;
}
