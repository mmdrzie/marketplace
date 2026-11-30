'use client';

import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion';

export const HERO_WORDS = [
  'خرید و فروش امن',
  'مشاور خرید هوشمند',
  'مقایسه فنی خودروها',
  'برآورد قیمت لحظه‌ای',
  'آگهی‌های تضمین شده',
  'جستجوی پیشرفته',
] as const;

const EASE = [0.22, 1, 0.36, 1] as const;

export function RotatingWord({ words = HERO_WORDS }: { words?: readonly string[] }) {
  const reducedMotion = usePrefersReducedMotion();
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (reducedMotion || words.length < 2) return;
    const interval = window.setInterval(() => {
      setIndex((current) => (current + 1) % words.length);
    }, 2600);
    return () => window.clearInterval(interval);
  }, [reducedMotion, words.length]);

  return (
    <span className="inline-grid align-baseline">
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={index}
          className="col-start-1 row-start-1 text-transparent bg-clip-text bg-gradient-to-l from-primary via-primary/85 to-primary/60"
          initial={reducedMotion ? false : { opacity: 0, y: 14, filter: 'blur(8px)' }}
          animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
          exit={reducedMotion ? undefined : { opacity: 0, y: -14, filter: 'blur(8px)' }}
          transition={{ duration: reducedMotion ? 0 : 0.6, ease: EASE }}
        >
          {words[index]}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}
