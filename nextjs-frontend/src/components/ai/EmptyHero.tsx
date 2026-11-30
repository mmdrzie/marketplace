'use client';

import { m } from 'framer-motion';
import type { AiStatus, AiVoiceStatus } from '@/types/ai';
import { DUR, EASE } from '@/lib/motion';
import { cn } from '@/lib/utils';
import { AiOrb } from './AiOrb';
import { SuggestionChips } from './SuggestionChips';

const STATUS_LABEL: Record<AiStatus, string> = {
  idle: 'آماده برای پرسش',
  listening: 'در حال گوش دادن',
  transcribing: 'در حال تبدیل صدا به متن',
  thinking: 'در حال اندیشیدن',
  searching: 'در حال جستجو در بازارگاه',
  streaming: 'در حال نوشتن پاسخ',
  speaking: 'در حال صحبت',
  done: 'پاسخ آماده شد',
  error: 'مشکلی پیش آمد',
};

export interface EmptyHeroProps {
  collapsed: boolean;
  state: AiStatus;
  voiceStatus: AiVoiceStatus;
  level?: number;
  onPick: (prompt: string) => void;
  disabled?: boolean;
  reducedMotion?: boolean;
  className?: string;
}

export function EmptyHero({
  collapsed,
  state,
  voiceStatus,
  level = 0,
  onPick,
  disabled = false,
  reducedMotion = false,
  className,
}: EmptyHeroProps) {
  return (
    <section
      className={cn(
        'relative flex flex-col items-center text-center',
        collapsed ? 'pb-2 pt-3' : 'pb-8 pt-8 sm:pb-10 sm:pt-12',
        className,
      )}
    >
      {/* The same orb node shrinks via a shared transform after the first message. */}
      <div className="h-24 w-24 sm:h-28 sm:w-28">
        <m.div
          className="h-full w-full origin-top"
          animate={{ scale: collapsed ? 0.4 : 1 }}
          transition={
            reducedMotion ? { duration: 0 } : { duration: DUR.slow, ease: EASE }
          }
        >
          <AiOrb
            state={state}
            voiceStatus={voiceStatus}
            level={level}
            reducedMotion={reducedMotion}
            className="h-full w-full"
          />
        </m.div>
      </div>

      <m.div
        hidden={collapsed}
        inert={collapsed}
        aria-hidden={collapsed}
        initial={reducedMotion ? false : { opacity: 0, y: 8 }}
        animate={{ opacity: collapsed ? 0 : 1, y: collapsed ? -8 : 0 }}
        transition={
          reducedMotion ? { duration: 0 } : { duration: DUR.base, ease: EASE }
        }
      >
        <h1 className="mt-4 text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
          دستیار هوشمند بازار
        </h1>
        <p className="mx-auto mt-2 max-w-lg text-sm leading-relaxed text-muted-foreground">
          به زبان طبیعی بپرسید؛ دستیار در آگهیها، قطعات، تعمیرگاهها،
          مناقصات و دانشنامه جستجو میکند.
        </p>
        <SuggestionChips
          onPick={onPick}
          disabled={disabled}
          reducedMotion={reducedMotion}
          className="mt-5"
        />
      </m.div>

      {collapsed ? (
        <m.div
          className="mt-1 flex items-center gap-2 text-[11px] text-muted-foreground"
          initial={reducedMotion ? false : { opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={
            reducedMotion ? { duration: 0 } : { duration: DUR.base, ease: EASE }
          }
        >
          <span className="font-medium text-foreground">دستیار بازار</span>
          <span aria-hidden="true">·</span>
          <span>{STATUS_LABEL[state]}</span>
        </m.div>
      ) : null}
    </section>
  );
}

export default EmptyHero;
