'use client';

import type { AiResultItem } from '@/types/ai';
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
    <section
      dir="rtl"
      aria-label="نتایج پیشنهادی دستیار"
      className={cn(
        '-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0',
        '[&::-webkit-scrollbar]:hidden',
        className,
      )}
      style={{ scrollbarWidth: 'none' }}
    >
      {items.map((item) => (
        <ResultCard key={item.id} item={item} reducedMotion={reducedMotion} />
      ))}
    </section>
  );
}

export default ResultCarousel;
