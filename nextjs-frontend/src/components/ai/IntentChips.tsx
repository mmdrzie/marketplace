'use client';

import { m } from 'framer-motion';
import type { AiFilter } from '@/types/ai';
import { SPRING } from '@/lib/motion';
import { cn, toPersianNumber } from '@/lib/utils';

const FILTER_LABEL: Record<string, string> = {
  q: 'جستجو',
  brand: 'برند',
  model: 'مدل',
  city: 'شهر',
  category: 'دسته',
  priceMin: 'کف قیمت',
  priceMax: 'سقف قیمت',
  yearFrom: 'از سال',
  yearTo: 'تا سال',
};

export interface IntentChipsProps {
  filters: AiFilter[];
  onSelect?: (filter: AiFilter) => void;
  reducedMotion?: boolean;
  className?: string;
}

export function IntentChips({
  filters,
  onSelect,
  reducedMotion = false,
  className,
}: IntentChipsProps) {
  if (filters.length === 0) return null;

  return (
    <div
      dir="rtl"
      className={cn('flex flex-wrap justify-end gap-2', className)}
      aria-label="فیلترهای تشخیص دادهشده"
    >
      {filters.map((filter, index) => {
        const animation = {
          initial: reducedMotion ? false : { opacity: 0, scale: 0.88 },
          animate: { opacity: 1, scale: 1 },
          transition: reducedMotion
            ? { duration: 0 }
            : { ...SPRING, delay: index * 0.05 },
        };
        const numeric = /^\d+$/.test(filter.value);
        const content = (
          <>
            <span className="text-[10px] text-muted-foreground">
              {FILTER_LABEL[filter.key] ?? filter.key}
            </span>
            <span className="text-[11px] font-medium text-foreground tabular-nums">
              {numeric ? toPersianNumber(filter.value) : filter.value}
            </span>
          </>
        );
        const classes = cn(
          'inline-flex items-center gap-1.5 rounded-full border border-amber/25 bg-amber/5 px-3 py-1.5 text-right',
          onSelect &&
            'hover:border-amber/50 hover:bg-amber/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber',
        );

        return onSelect ? (
          <m.button
            key={`${filter.key}-${filter.value}`}
            type="button"
            onClick={() => onSelect(filter)}
            className={classes}
            {...animation}
          >
            {content}
          </m.button>
        ) : (
          <m.span
            key={`${filter.key}-${filter.value}`}
            className={classes}
            {...animation}
          >
            {content}
          </m.span>
        );
      })}
    </div>
  );
}

export default IntentChips;
