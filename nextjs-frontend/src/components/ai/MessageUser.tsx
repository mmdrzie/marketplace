'use client';

import { m } from 'framer-motion';
import type { AiChatMessage } from '@/types/ai';
import { DUR, EASE } from '@/lib/motion';
import { cn } from '@/lib/utils';

export interface MessageUserProps {
  message: AiChatMessage;
  reducedMotion?: boolean;
  className?: string;
}

export function MessageUser({ message, reducedMotion = false, className }: MessageUserProps) {
  return (
    <m.div
      dir="rtl"
      className={cn('flex justify-start', className)}
      initial={reducedMotion ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={reducedMotion ? { duration: 0 } : { duration: DUR.base, ease: EASE }}
    >
      <div className="max-w-[86%] rounded-3xl rounded-tl-sm bg-primary px-4 py-3 text-sm leading-7 text-primary-foreground shadow-md sm:max-w-md">
        <span className="mb-0.5 block text-[10px] font-medium opacity-70">شما</span>
        <span className="whitespace-pre-wrap">{message.content}</span>
      </div>
    </m.div>
  );
}

export default MessageUser;
