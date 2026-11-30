'use client';

import type { AiChatMessage } from '@/types/ai';
import { cn } from '@/lib/utils';

export interface MessageUserProps {
  message: AiChatMessage;
  className?: string;
}

export function MessageUser({ message, className }: MessageUserProps) {
  return (
    <div dir="rtl" className={cn('flex justify-start', className)}>
      <div className="max-w-[86%] rounded-2xl rounded-bl-sm bg-primary px-4 py-3 text-sm leading-relaxed text-primary-foreground shadow-md sm:max-w-md">
        <span className="whitespace-pre-wrap">{message.content}</span>
      </div>
    </div>
  );
}

export default MessageUser;
