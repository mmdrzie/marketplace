'use client';

import { useEffect, useRef } from 'react';
import { animate, motion, useInView, useMotionValue, useTransform } from 'framer-motion';
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion';

interface CountUpProps {
  value: number;
  suffix: string;
  loading?: boolean;
}

const formatter = new Intl.NumberFormat('fa-IR');

export function CountUp({ value, suffix, loading = false }: CountUpProps) {
  const ref = useRef<HTMLSpanElement>(null);
  const reducedMotion = usePrefersReducedMotion();
  const inView = useInView(ref, { once: true, margin: '-40px' });
  const mv = useMotionValue(0);
  const text = useTransform(mv, (latest) => `${formatter.format(Math.round(latest))}${suffix}`);

  useEffect(() => {
    if (!inView || loading) return;
    if (reducedMotion) {
      mv.set(value);
      return;
    }
    const controls = animate(mv, value, { duration: 1.8, ease: [0.22, 1, 0.36, 1] });
    return () => controls.stop();
  }, [inView, loading, mv, reducedMotion, value]);

  return (
    <span ref={ref}>
      {loading ? '—' : <motion.span>{text}</motion.span>}
    </span>
  );
}
