'use client';

import type { KeyboardEvent, RefObject } from 'react';
import { AudioLines, Mic, MicOff, Send, Square } from 'lucide-react';
import type { AiVoiceStatus } from '@/types/ai';
import { cn } from '@/lib/utils';
import { VoiceWave } from './VoiceWave';

export interface ChatInputProps {
  value: string;
  onChange: (value: string) => void;
  onSend: (text: string) => void | Promise<void>;
  busy: boolean;
  onStop: () => void;
  voiceStatus: AiVoiceStatus;
  voiceSupported: boolean;
  onVoiceToggle: () => void | Promise<void>;
  voiceLevel?: number;
  textareaRef?: RefObject<HTMLTextAreaElement | null>;
  reducedMotion?: boolean;
  className?: string;
}

export function ChatInput({
  value,
  onChange,
  onSend,
  busy,
  onStop,
  voiceStatus,
  voiceSupported,
  onVoiceToggle,
  voiceLevel = 0,
  textareaRef,
  reducedMotion = false,
  className,
}: ChatInputProps) {
  const voiceActive =
    voiceStatus === 'listening' || voiceStatus === 'transcribing';
  const canSend = value.trim().length > 0 && !busy;

  const submit = async () => {
    const trimmed = value.trim();
    if (!trimmed || busy) return;
    await onSend(trimmed);
    onChange('');
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void submit();
    }
  };

  const micLabel = !voiceSupported
    ? 'میکروفون در این مرورگر پشتیبانی نمیشود'
    : voiceActive
      ? 'توقف گوش دادن'
      : voiceStatus === 'speaking'
        ? 'توقف صحبت دستیار'
        : 'شروع صحبت با دستیار';

  return (
    <div
      className={cn(
        'sticky bottom-0 z-30 border-t border-border-subtle bg-background/85 backdrop-blur-xl',
        className,
      )}
      style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
    >
      <div className="mx-auto w-full max-w-5xl px-1 pt-3">
        {voiceActive ? (
          <div className="mb-2 flex items-center justify-center gap-2 text-[11px] text-amber">
            <VoiceWave
              level={voiceLevel}
              active
              reducedMotion={reducedMotion}
              className="h-7 w-24"
            />
            <span>در حال گوش دادن…</span>
          </div>
        ) : null}

        <form
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
          className="flex items-end gap-2"
        >
          <div className="relative flex-1">
            <textarea
              ref={textareaRef}
              value={value}
              onChange={(event) => onChange(event.target.value)}
              onKeyDown={handleKeyDown}
              rows={2}
              maxLength={1000}
              disabled={busy}
              dir="rtl"
              aria-label="پیام خود را برای دستیار بنویسید"
              aria-busy={busy}
              placeholder="پرسش خود را بنویسید…"
              className="glass-input w-full resize-none rounded-2xl py-3 pl-12 pr-4 text-sm leading-relaxed text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber disabled:cursor-not-allowed disabled:opacity-60"
            />
            <button
              type="button"
              onClick={() => void onVoiceToggle()}
              disabled={!voiceSupported}
              aria-label={micLabel}
              title={micLabel}
              className={cn(
                'absolute bottom-2.5 left-2.5 flex h-8 w-8 items-center justify-center rounded-xl border border-border-subtle bg-surface-2/80 text-muted-foreground hover:border-amber/40 hover:text-amber focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber',
                voiceActive && 'border-amber/50 bg-amber/15 text-amber',
                !voiceSupported && 'cursor-not-allowed opacity-40',
              )}
            >
              {!voiceSupported ? (
                <MicOff className="h-4 w-4" aria-hidden="true" />
              ) : voiceActive ? (
                <AudioLines className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Mic className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>

          {busy ? (
            <button
              type="button"
              onClick={onStop}
              aria-label="توقف پاسخ دستیار"
              title="توقف پاسخ"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-destructive/40 bg-destructive/10 text-destructive hover:bg-destructive/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber"
            >
              <Square className="h-4 w-4 fill-current" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="submit"
              disabled={!canSend}
              aria-label="ارسال پیام"
              title="ارسال پیام"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-md transition-transform hover:scale-105 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:scale-100"
            >
              <Send className="h-4 w-4 -scale-x-100" aria-hidden="true" />
            </button>
          )}
        </form>

        {!voiceSupported ? (
          <p className="mt-1.5 text-center text-[10px] text-muted-foreground">
            ورود صوتی در این مرورگر در دسترس نیست؛ میتوانید بنویسید.
          </p>
        ) : null}
      </div>
    </div>
  );
}

export default ChatInput;
