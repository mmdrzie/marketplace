'use client';

import Link from 'next/link';
import { m } from 'framer-motion';
import { MapPin } from 'lucide-react';
import type { AiResultItem, AiResultType } from '@/types/ai';
import { DUR, EASE } from '@/lib/motion';
import { cn, toPersianNumber } from '@/lib/utils';

const TYPE_LABEL: Record<AiResultType, string> = {
  listing: 'آگهی',
  part: 'قطعه',
  workshop: 'تعمیرگاه',
  tender: 'مناقصه',
  content: 'محتوا',
};

export interface ResultCardProps {
  item: AiResultItem;
  reducedMotion?: boolean;
  className?: string;
}

export function ResultCard({
  item,
  reducedMotion = false,
  className,
}: ResultCardProps) {
  const score = Math.max(0, Math.min(100, Math.round(item.matchScore)));

  return (
    <m.article
      dir="rtl"
      className={cn(
        'w-[82vw] max-w-[320px] shrink-0 snap-start overflow-hidden rounded-2xl border border-border-subtle bg-surface-1/90 p-4 shadow-sm sm:w-[300px]',
        className,
      )}
      initial={reducedMotion ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: DUR.base, ease: EASE }}
      whileHover={reducedMotion ? undefined : { y: -3 }}
    >
      <Link
        href={item.url}
        prefetch={false}
        className="block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber"
      >
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <span className="rounded-full border border-amber/25 bg-amber/10 px-2.5 py-0.5 text-[11px] font-medium text-amber">
            {TYPE_LABEL[item.type]}
          </span>
          {item.city ? (
            <span className="flex items-center gap-1 text-[11px] text-muted-foreground">
              <MapPin className="h-3 w-3" aria-hidden="true" />
              {item.city}
            </span>
          ) : null}
        </div>

        <h3 className="line-clamp-2 text-sm font-semibold text-foreground">
          {item.title}
        </h3>
        {item.subtitle ? (
          <p className="mt-1 line-clamp-1 text-xs text-muted-foreground">
            {item.subtitle}
          </p>
        ) : null}

        <div className="mt-3 flex items-end justify-between gap-2">
          <span className="text-sm font-semibold text-amber-bright">
            {item.price ?? 'استعلام'}
          </span>
          <span className="text-[10px] text-muted-foreground">
            تناسب {toPersianNumber(score)}٪
          </span>
        </div>
        <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-border-subtle">
          <m.div
            aria-hidden="true"
            className="h-full w-full origin-right rounded-full bg-gradient-to-l from-amber-bright to-primary"
            initial={{ scaleX: 0 }}
            animate={{ scaleX: score / 100 }}
            transition={{ duration: DUR.slow, ease: EASE }}
          />
        </div>
      </Link>
    </m.article>
  );
}

export default ResultCard;
