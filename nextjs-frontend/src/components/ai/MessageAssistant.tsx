'use client';

import { m } from 'framer-motion';
import { Sparkles } from 'lucide-react';
import type { AiChatMessage, AiStatus, AiVoiceStatus } from '@/types/ai';
import { DUR, EASE } from '@/lib/motion';
import { cn, toPersianNumber } from '@/lib/utils';
import { NeuralCore } from './NeuralCore';
import { StreamingText } from './StreamingText';

export interface MessageAssistantProps {
  message: AiChatMessage;
  streaming?: boolean;
  reducedMotion?: boolean;
  /** Live canvas avatar for the in-flight answer; static badge afterwards. */
  live?: boolean;
  state?: AiStatus;
  voiceStatus?: AiVoiceStatus;
  level?: number;
  sourceCount?: number;
  hasResults?: boolean;
  className?: string;
}

export function MessageAssistant({
  message,
  streaming = false,
  reducedMotion = false,
  live = false,
  state = 'idle',
  voiceStatus = 'idle',
  level = 0,
  sourceCount = 0,
  hasResults = false,
  className,
}: MessageAssistantProps) {
  return (
    <m.div
      dir="rtl"
      className={cn('flex justify-end gap-3', className)}
      initial={reducedMotion ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={reducedMotion ? { duration: 0 } : { duration: DUR.base, ease: EASE }}
    >
      <div className="relative mt-0.5 h-9 w-9 shrink-0 overflow-hidden rounded-xl border border-amber/25 bg-amber/5">
        {live ? (
          <NeuralCore
            state={state}
            voiceStatus={voiceStatus}
            level={level}
            detail="avatar"
            reducedMotion={reducedMotion}
          />
        ) : (
          <span className="flex h-full w-full items-center justify-center text-amber">
            <Sparkles className="h-4 w-4" aria-hidden="true" />
          </span>
        )}
      </div>

      <div className="min-w-0 max-w-[88%] rounded-3xl rounded-tr-sm border border-border-subtle bg-surface-1/85 px-4 py-3 shadow-sm sm:max-w-2xl">
        <div className="mb-2 flex items-center gap-2">
          <span className="text-[11px] font-semibold text-foreground">دستیار بازار</span>
          <span className="h-3 w-px bg-border" aria-hidden="true" />
          <span className="text-[10px] text-muted-foreground">پاسخ از داده بازارگاه</span>
        </div>
        <div className="text-sm leading-7 text-foreground">
          <StreamingText
            text={message.content}
            streaming={streaming}
            reducedMotion={reducedMotion}
          />
        </div>
        {sourceCount > 0 && !streaming ? (
          <p className="mt-3 border-t border-border-subtle pt-2 text-[10px] text-muted-foreground">
            {toPersianNumber(sourceCount)} منبع بررسی شد
            {hasResults ? ' · نتایج در کارتهای پایین' : ''}
          </p>
        ) : null}
      </div>
    </m.div>
  );
}

export default MessageAssistant;
