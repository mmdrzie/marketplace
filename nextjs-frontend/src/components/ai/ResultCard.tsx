'use client';

import Link from 'next/link';
import { m, useMotionValue, useSpring, useTransform } from 'framer-motion';
import type { MouseEvent } from 'react';
import { ArrowUpLeft, MapPin } from 'lucide-react';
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

export function ResultCard({ item, reducedMotion = false, className }: ResultCardProps) {
  const score = Math.max(0, Math.min(100, Math.round(item.matchScore)));
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const rotateY = useSpring(useTransform(mx, [-0.5, 0.5], [-7, 7]), { stiffness: 220, damping: 22 });
  const rotateX = useSpring(useTransform(my, [-0.5, 0.5], [7, -7]), { stiffness: 220, damping: 22 });

  const onMove = (event: MouseEvent<HTMLElement>) => {
    if (reducedMotion) return;
    const rect = event.currentTarget.getBoundingClientRect();
    mx.set((event.clientX - rect.left) / rect.width - 0.5);
    my.set((event.clientY - rect.top) / rect.height - 0.5);
  };
  const onLeave = () => {
    mx.set(0);
    my.set(0);
  };

  const image = item.imageUrl?.replace(/["']/g, '');

  return (
    <m.article
      dir="rtl"
      className={cn('[perspective:900px]', className)}
      initial={reducedMotion ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: DUR.base, ease: EASE }}
    >
      <m.div
        onMouseMove={onMove}
        onMouseLeave={onLeave}
        style={reducedMotion ? undefined : { rotateX, rotateY, transformStyle: 'preserve-3d' }}
        className="group relative h-full overflow-hidden rounded-2xl border border-border-subtle bg-surface-1/85 shadow-sm transition-colors hover:border-amber/40"
      >
        <Link
          href={item.url}
          prefetch={false}
          className="flex h-full flex-col rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber"
        >
          <div className="relative h-28 overflow-hidden bg-surface-2">
            {image ? (
              <div
                className="absolute inset-0 bg-cover bg-center transition-transform duration-500 group-hover:scale-105"
                style={{ backgroundImage: `url("${image}")` }}
                aria-hidden="true"
              />
            ) : null}
            <div className="absolute inset-0 bg-gradient-to-t from-surface-1 via-surface-1/20 to-transparent" />
            <span className="absolute right-3 top-3 rounded-full border border-amber/25 bg-background/80 px-2.5 py-0.5 text-[10px] font-medium text-amber backdrop-blur-sm">
              {TYPE_LABEL[item.type]}
            </span>
            <span className="absolute bottom-2 left-3 flex h-9 w-9 items-center justify-center rounded-full border border-amber/25 bg-background/85 text-[10px] font-semibold text-amber backdrop-blur-sm tabular-nums">
              {toPersianNumber(score)}٪
            </span>
          </div>

          <div className="flex flex-1 flex-col p-3.5">
            <h3 className="line-clamp-2 text-sm font-semibold leading-6 text-foreground">
              {item.title}
            </h3>
            {item.subtitle ? (
              <p className="mt-1 line-clamp-1 text-[11px] text-muted-foreground">{item.subtitle}</p>
            ) : null}
            <div className="mt-auto flex items-end justify-between gap-2 pt-3">
              <span className="text-sm font-semibold text-amber-bright">
                {item.price ?? 'استعلام'}
              </span>
              {item.city ? (
                <span className="flex items-center gap-1 text-[10px] text-muted-foreground">
                  <MapPin className="h-3 w-3" aria-hidden="true" />
                  {item.city}
                </span>
              ) : null}
            </div>
          </div>
          <ArrowUpLeft
            className="pointer-events-none absolute left-3 top-3 h-4 w-4 -rotate-90 text-muted-foreground/0 transition-colors group-hover:text-amber"
            aria-hidden="true"
          />
        </Link>
      </m.div>
    </m.article>
  );
}

export default ResultCard;
