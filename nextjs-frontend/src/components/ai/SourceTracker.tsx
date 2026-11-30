'use client';

import { m } from 'framer-motion';
import {
  Building2,
  CarFront,
  FileText,
  Newspaper,
  Wrench,
} from 'lucide-react';
import type { AiSource, AiSourceState } from '@/types/ai';
import { DUR, EASE } from '@/lib/motion';
import { cn, toPersianNumber } from '@/lib/utils';

const SOURCE_META = {
  listings: { label: 'آگهیها', icon: CarFront },
  parts: { label: 'قطعات', icon: Wrench },
  workshops: { label: 'تعمیرگاهها', icon: Building2 },
  tenders: { label: 'مناقصات', icon: FileText },
  content: { label: 'دانشنامه', icon: Newspaper },
} as const satisfies Record<AiSource, { label: string; icon: typeof CarFront }>;

const STATE_META = {
  pending: { label: 'در انتظار', dot: 'bg-muted-foreground/40' },
  running: { label: 'در حال جستجو', dot: 'bg-amber' },
  done: { label: 'یافت شد', dot: 'bg-success' },
  error: { label: 'خطا', dot: 'bg-destructive' },
} as const;

export interface SourceTrackerProps {
  sources: AiSourceState[];
  reducedMotion?: boolean;
  className?: string;
}

export function SourceTracker({
  sources,
  reducedMotion = false,
  className,
}: SourceTrackerProps) {
  if (sources.length === 0) return null;

  return (
    <div
      dir="rtl"
      className={cn('space-y-2.5', className)}
      aria-label="منابع مورد جستجو"
    >
      {sources.map((sourceState) => {
        const meta = SOURCE_META[sourceState.source];
        const Icon = meta.icon;
        const state = STATE_META[sourceState.state];
        const isRunning = sourceState.state === 'running';

        const barAnimation = isRunning && !reducedMotion
          ? { scaleX: [0, 1] }
          : {
              scaleX:
                sourceState.state === 'done' || sourceState.state === 'error'
                  ? 1
                  : isRunning
                    ? 0.55
                    : 0,
            };

        return (
          <div key={sourceState.source} className="rounded-xl border border-border-subtle bg-surface-1/70 px-3 py-2.5">
            <div className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-2 text-xs font-medium text-foreground">
                <Icon className="h-3.5 w-3.5 text-amber" aria-hidden="true" />
                {meta.label}
              </span>
              <span className="flex items-center gap-2 text-[11px] text-muted-foreground">
                <span className="tabular-nums text-foreground">
                  {toPersianNumber(sourceState.count)}
                </span>
                <span className={cn('h-1.5 w-1.5 rounded-full', state.dot)} aria-hidden="true" />
                {state.label}
              </span>
            </div>
            <div className="mt-2 h-0.5 w-full overflow-hidden rounded-full bg-border-subtle">
              <m.div
                aria-hidden="true"
                className={cn(
                  'h-full w-full origin-right rounded-full',
                  sourceState.state === 'error' ? 'bg-destructive' : 'bg-amber',
                )}
                initial={{ scaleX: 0 }}
                animate={barAnimation}
                transition={
                  isRunning && !reducedMotion
                    ? { duration: 1.2, repeat: Infinity, ease: EASE }
                    : { duration: DUR.slow, ease: EASE }
                }
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default SourceTracker;
