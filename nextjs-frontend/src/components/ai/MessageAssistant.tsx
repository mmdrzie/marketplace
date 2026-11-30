'use client';

import { Sparkles } from 'lucide-react';
import type { AiChatMessage } from '@/types/ai';
import { cn } from '@/lib/utils';
import { StreamingText } from './StreamingText';

export interface MessageAssistantProps {
  message: AiChatMessage;
  streaming?: boolean;
  reducedMotion?: boolean;
  className?: string;
}

export function MessageAssistant({
  message,
  streaming = false,
  reducedMotion = false,
  className,
}: MessageAssistantProps) {
  return (
    <div dir="rtl" className={cn('flex justify-end', className)}>
      <div className="max-w-[92%] rounded-2xl rounded-br-sm border border-border-subtle bg-surface-1/90 px-4 py-3 text-sm text-foreground shadow-sm sm:max-w-xl">
        <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-medium text-amber">
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          <span>دستیار بازار</span>
        </div>
        <StreamingText
          text={message.content}
          streaming={streaming}
          reducedMotion={reducedMotion}
        />
      </div>
    </div>
  );
}

export default MessageAssistant;
