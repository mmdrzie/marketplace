'use client';

import { m } from 'framer-motion';
import { SPRING } from '@/lib/motion';
import { cn } from '@/lib/utils';

export const AI_EXAMPLE_PROMPTS = [
  'پیکان زیر ۵۰۰ میلیون تومان',
  'بهترین قطعات برای رنو تندر ۹۰',
  'کارگاه معتبر تعمیر گیربکس در تهران',
  'مناقصات خرید لاستیک در اصفهان',
] as const;

export interface SuggestionChipsProps {
  onPick: (prompt: string) => void;
  disabled?: boolean;
  reducedMotion?: boolean;
  className?: string;
}

export function SuggestionChips({
  onPick,
  disabled = false,
  reducedMotion = false,
  className,
}: SuggestionChipsProps) {
  return (
    <div
      dir="rtl"
      className={cn('flex flex-wrap justify-center gap-2', className)}
      aria-label="نمونه پرسشها"
    >
      {AI_EXAMPLE_PROMPTS.map((prompt, index) => (
        <m.button
          key={prompt}
          type="button"
          disabled={disabled}
          onClick={() => onPick(prompt)}
          className="rounded-full border border-border-subtle bg-surface-2/70 px-3.5 py-2 text-xs text-foreground hover:border-amber/40 hover:bg-amber/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber disabled:cursor-not-allowed disabled:opacity-50"
          initial={reducedMotion ? false : { opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={
            reducedMotion
              ? { duration: 0 }
              : { ...SPRING, delay: index * 0.05 }
          }
        >
          {prompt}
        </m.button>
      ))}
    </div>
  );
}

export default SuggestionChips;
