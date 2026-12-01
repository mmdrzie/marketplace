'use client';

import { m } from 'framer-motion';
import type { AiResultItem } from '@/types/ai';
import { DUR, EASE } from '@/lib/motion';
import { cn } from '@/lib/utils';
import { ResultCard } from './ResultCard';

export interface ResultCarouselProps {
  items: AiResultItem[];
  reducedMotion?: boolean;
  className?: string;
}

export function ResultCarousel({
  items,
  reducedMotion = false,
  className,
}: ResultCarouselProps) {
  if (items.length === 0) return null;

  return (
    <m.section
      dir="rtl"
      aria-label="نتایج یافتشده در بازارگاه"
      className={cn('pt-2', className)}
      initial={reducedMotion ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={reducedMotion ? { duration: 0 } : { duration: DUR.base, ease: EASE }}
    >
      <div className="mb-3 flex items-center gap-2">
        <span className="h-px w-6 bg-amber/40" aria-hidden="true" />
        <h2 className="text-[11px] font-semibold text-foreground">نتایج یافتشده</h2>
        <span className="text-[10px] text-muted-foreground">از بازارگاه، قابل باز شدن</span>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        {items.map((item) => (
          <ResultCard key={item.id} item={item} reducedMotion={reducedMotion} />
        ))}
      </div>
    </m.section>
  );
}

export default ResultCarousel;
