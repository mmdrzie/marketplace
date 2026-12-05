'use client';

import { m } from 'framer-motion';
import type { AiChatMessage } from '@/types/ai';
import { DUR, EASE } from '@/lib/motion';
import { cn } from '@/lib/utils';

export interface MessageUserProps {
  message: AiChatMessage;
  reducedMotion?: boolean;
  className?: string;
  /** Show a progressively recognised transcript that is not yet submitted. */
  live?: boolean;
}

export function MessageUser({ message, reducedMotion = false, className, live = false }: MessageUserProps) {
  return (
    <m.div
      dir="rtl"
      aria-hidden={live || undefined}
      className={cn('flex justify-start', className)}
      initial={reducedMotion ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reducedMotion ? 0 : DUR.base, ease: EASE }}
    >
      <div className="max-w-[86%] rounded-3xl rounded-tl-sm bg-primary px-4 py-3 text-sm leading-7 text-primary-foreground shadow-md sm:max-w-md">
        <span className="mb-0.5 block text-[10px] font-medium opacity-70">
          {live ? 'در حال شنیدن…' : 'شما'}
        </span>
        <span className="whitespace-pre-wrap">{message.content}</span>
        {live ? (
          <span
            aria-hidden="true"
            className="ms-1 inline-block h-4 w-0.5 animate-pulse rounded-full bg-primary-foreground/70 align-middle"
          />
        ) : null}
      </div>
    </m.div>
  );
}

export default MessageUser;
