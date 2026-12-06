'use client';

import { createPortal } from 'react-dom';
import { AnimatePresence, m } from 'framer-motion';
import { AudioLines } from 'lucide-react';
import { DUR, EASE } from '@/lib/motion';
import { cn, toPersianNumber } from '@/lib/utils';

export interface PreparationDialogProps {
  open: boolean;
  /** 0..100, or null while the total size is unknown. */
  percent: number | null;
  reducedMotion?: boolean;
  title?: string;
  description?: string;
}

function clampPercent(value: number | null): number | null {
  if (value === null || !Number.isFinite(value)) return null;
  return Math.max(0, Math.min(100, Math.round(value)));
}

/**
 * Generic first-run preparation dialog. It intentionally talks about
 * "preparation" only: the UI never exposes which engine, model or file is
 * being downloaded.
 */
export function PreparationDialog({
  open,
  percent,
  reducedMotion = false,
  title = 'در حال آماده‌سازی…',
  description = 'برای شروع پاسخ صوتی، اجزای لازم آماده می‌شوند. این کار فقط بار اول کمی طول می‌کشد.',
}: PreparationDialogProps) {
  const value = clampPercent(percent);

  const content = (
    <AnimatePresence>
      {open ? (
        <m.div
          key="preparation"
          initial={reducedMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={reducedMotion ? undefined : { opacity: 0 }}
          transition={
            reducedMotion
              ? { duration: 0 }
              : { duration: DUR.fast, ease: EASE, delay: 0.25 }
          }
          className="fixed inset-0 z-[120] flex items-center justify-center bg-background/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="preparation-title"
          aria-describedby="preparation-description"
        >
          <m.div
            initial={reducedMotion ? false : { opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reducedMotion ? undefined : { opacity: 0, y: 8, scale: 0.98 }}
            transition={
              reducedMotion ? { duration: 0 } : { duration: DUR.base, ease: EASE }
            }
            className="w-full max-w-sm rounded-3xl border border-border-subtle bg-card p-6 text-center shadow-card"
          >
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-amber/30 bg-amber/10 text-amber">
              <AudioLines
                className={cn('h-6 w-6', !reducedMotion && 'animate-pulse')}
                aria-hidden="true"
              />
            </div>

            <h2
              id="preparation-title"
              className="mt-4 text-base font-semibold text-foreground"
            >
              {title}
            </h2>
            <p
              id="preparation-description"
              className="mt-2 text-xs leading-6 text-muted-foreground"
            >
              {description}
            </p>

            <div className="mt-5">
              <div
                className="h-2 overflow-hidden rounded-full bg-surface-2"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={value ?? undefined}
                aria-valuetext={
                  value === null ? 'در حال آماده‌سازی' : `${toPersianNumber(value)} درصد`
                }
              >
                <div
                  className={cn(
                    'h-full rounded-full bg-amber transition-[width] duration-300 ease-out',
                    value === null && !reducedMotion && 'animate-pulse',
                  )}
                  style={{ width: value === null ? '32%' : `${value}%` }}
                />
              </div>
              <div className="mt-2 flex items-center justify-between text-[11px] text-muted-foreground">
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber"
                    aria-hidden="true"
                  />
                  در حال آماده‌سازی
                </span>
                <span className="font-medium tabular-nums text-foreground">
                  {value === null ? '…' : `${toPersianNumber(value)}٪`}
                </span>
              </div>
            </div>
          </m.div>
        </m.div>
      ) : null}
    </AnimatePresence>
  );

  // A portal keeps the dialog above every blurred/transformed layout layer and
  // avoids hydration work: it is only rendered after the client mount, and the
  // dialog is closed on first paint.
  if (typeof document === 'undefined') return null;
  return createPortal(content, document.body);
}

export default PreparationDialog;
