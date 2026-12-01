'use client';

import { useState } from 'react';
import type { KeyboardEvent, RefObject } from 'react';
import { AnimatePresence, m } from 'framer-motion';
import { ArrowUp, AudioLines, Maximize2, Mic, MicOff, PhoneCall, PhoneOff, Square } from 'lucide-react';
import type { AiVoiceStatus } from '@/types/ai';
import { DUR, EASE } from '@/lib/motion';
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
  liveMode?: boolean;
  onLiveToggle?: () => void | Promise<void>;
  onOrbFocus?: () => void;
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
  liveMode = false,
  onLiveToggle,
  onOrbFocus,
  textareaRef,
  reducedMotion = false,
  className,
}: ChatInputProps) {
  const [focused, setFocused] = useState(false);
  const voiceActive = voiceStatus === 'listening' || voiceStatus === 'transcribing';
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
      className={cn('relative z-30 pt-2', className)}
      style={{ paddingBottom: 'max(0.5rem, env(safe-area-inset-bottom))' }}
    >
      <m.div
        dir="rtl"
        initial={false}
        animate={reducedMotion ? undefined : { y: focused ? -3 : 0 }}
        transition={reducedMotion ? { duration: 0 } : { duration: DUR.base, ease: EASE }}
        className={cn(
          'glass-strong relative rounded-[26px] p-2.5 shadow-lg transition-shadow duration-300',
          focused && 'shadow-[0_18px_50px_-16px_rgba(180,83,9,0.35)]',
        )}
      >
        {/* Moving top light — quiet, only while the field is active. */}
        <div className="absolute inset-x-8 -top-px h-px overflow-hidden rounded-full" aria-hidden="true">
          <div className="h-px w-full bg-gradient-to-l from-transparent via-amber/60 to-transparent" />
        </div>
        <div
          className={cn(
            'pointer-events-none absolute -inset-px rounded-[26px] border transition-colors duration-300',
            focused ? 'border-amber/25' : 'border-transparent',
          )}
          aria-hidden="true"
        />

        <AnimatePresence initial={false}>
          {voiceActive ? (
            <m.div
              key="voice"
              initial={reducedMotion ? false : { opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={reducedMotion ? undefined : { opacity: 0, height: 0 }}
              transition={reducedMotion ? { duration: 0 } : { duration: DUR.base, ease: EASE }}
              className="overflow-hidden"
            >
              <div className="mb-2 flex items-center justify-center gap-3 rounded-2xl bg-amber/5 py-2 text-[11px] text-amber">
                <VoiceWave
                  level={voiceLevel}
                  active
                  reducedMotion={reducedMotion}
                  className="h-6 w-20"
                />
                <span className="relative flex h-1.5 w-1.5" aria-hidden="true">
                  <span className="absolute inset-0 animate-ping rounded-full bg-amber/70" />
                  <span className="relative h-1.5 w-1.5 rounded-full bg-amber" />
                </span>
                <span>در حال گوش دادن…</span>
              </div>
            </m.div>
          ) : null}
        </AnimatePresence>

        <div className="relative flex items-end gap-2">
          <div className="relative min-w-0 flex-1">
            <textarea
              ref={textareaRef}
              value={value}
              onChange={(event) => onChange(event.target.value)}
              onKeyDown={handleKeyDown}
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              style={{ outline: 'none' }}
              rows={1}
              maxLength={1000}
              disabled={busy}
              dir="rtl"
              aria-label="پیام خود را برای دستیار بنویسید"
              aria-busy={busy}
              placeholder="پرسش خود را بنویسید…"
              className={cn(
                'max-h-40 min-h-[46px] w-full resize-none bg-transparent px-3 py-3.5 pl-12 text-sm leading-relaxed text-foreground',
                'placeholder:text-muted-foreground/70 focus:outline-none focus-visible:outline-none focus:ring-0 focus-visible:ring-0',
                'disabled:cursor-not-allowed disabled:opacity-50',
              )}
            />
            <m.button
              type="button"
              onClick={() => void onVoiceToggle()}
              disabled={!voiceSupported}
              whileHover={reducedMotion || !voiceSupported ? undefined : { scale: 1.07 }}
              whileTap={reducedMotion ? undefined : { scale: 0.92 }}
              aria-label={micLabel}
              title={micLabel}
              className={cn(
                'absolute bottom-2 left-2 flex h-9 w-9 items-center justify-center rounded-xl border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber',
                voiceActive
                  ? 'border-amber/50 bg-amber/15 text-amber'
                  : 'border-border-subtle bg-surface-2/60 text-muted-foreground hover:border-amber/40 hover:text-amber',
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
            </m.button>
          </div>

          {liveMode && onOrbFocus ? (
            <m.button
              type="button"
              onClick={onOrbFocus}
              whileHover={reducedMotion ? undefined : { scale: 1.06 }}
              whileTap={reducedMotion ? undefined : { scale: 0.92 }}
              aria-label="نمای کره"
              title="نمای کره"
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-amber/30 bg-amber/5 text-amber transition-colors hover:border-amber/50 hover:bg-amber/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber"
            >
              <Maximize2 className="h-4 w-4" aria-hidden="true" />
            </m.button>
          ) : null}

          {onLiveToggle && voiceSupported ? (
            <m.button
              type="button"
              onClick={() => void onLiveToggle()}
              whileHover={reducedMotion ? undefined : { scale: 1.04 }}
              whileTap={reducedMotion ? undefined : { scale: 0.94 }}
              aria-label={liveMode ? 'پایان مکالمه زنده' : 'شروع مکالمه زنده'}
              title={liveMode ? 'پایان مکالمه زنده' : 'شروع مکالمه زنده'}
              className={cn(
                'relative flex h-12 shrink-0 items-center justify-center gap-2 overflow-hidden rounded-2xl border px-3 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber sm:px-4',
                liveMode
                  ? 'border-destructive/40 bg-destructive/10 text-destructive'
                  : 'border-amber/30 bg-amber/5 text-amber hover:border-amber/50 hover:bg-amber/10',
              )}
            >
              {liveMode && !reducedMotion ? (
                <span className="absolute inset-0 animate-pulse bg-destructive/10" aria-hidden="true" />
              ) : null}
              {liveMode ? (
                <>
                  <span className="relative flex h-2 w-2" aria-hidden="true">
                    <span className="absolute inset-0 animate-ping rounded-full bg-destructive/70" />
                    <span className="relative h-2 w-2 rounded-full bg-destructive" />
                  </span>
                  <PhoneOff className="relative h-4 w-4" aria-hidden="true" />
                  <span className="relative hidden sm:inline">پایان تماس</span>
                </>
              ) : (
                <>
                  <PhoneCall className="h-4 w-4" aria-hidden="true" />
                  <span className="hidden sm:inline">مکالمه زنده</span>
                </>
              )}
            </m.button>
          ) : null}

          <AnimatePresence mode="wait" initial={false}>
            {busy ? (
              <m.button
                key="stop"
                type="button"
                onClick={onStop}
                whileTap={reducedMotion ? undefined : { scale: 0.92 }}
                initial={reducedMotion ? false : { opacity: 0, scale: 0.85 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={reducedMotion ? undefined : { opacity: 0, scale: 0.85 }}
                transition={reducedMotion ? { duration: 0 } : { duration: DUR.fast, ease: EASE }}
                aria-label="توقف پاسخ دستیار"
                title="توقف پاسخ"
                className="relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-destructive/40 bg-destructive/10 text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber"
              >
                <span className="absolute inset-0 animate-pulse bg-destructive/10" aria-hidden="true" />
                <Square className="relative h-4 w-4 fill-current" aria-hidden="true" />
              </m.button>
            ) : (
              <m.button
                key="send"
                type="submit"
                disabled={!canSend}
                onClick={() => void submit()}
                whileHover={reducedMotion || !canSend ? undefined : { scale: 1.06, y: -1 }}
                whileTap={reducedMotion || !canSend ? undefined : { scale: 0.92 }}
                initial={reducedMotion ? false : { opacity: 0, scale: 0.85 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={reducedMotion ? undefined : { opacity: 0, scale: 0.85 }}
                transition={reducedMotion ? { duration: 0 } : { duration: DUR.fast, ease: EASE }}
                aria-label="ارسال پیام"
                title="ارسال پیام"
                className={cn(
                  'relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-2xl text-primary-foreground shadow-lg transition-colors',
                  canSend
                    ? 'bg-primary shadow-primary/25'
                    : 'cursor-not-allowed bg-surface-3 text-muted-foreground shadow-none',
                )}
              >
                {canSend && !reducedMotion ? (
                  <span className="absolute inset-0 bg-gradient-to-tl from-amber/40 via-transparent to-transparent" aria-hidden="true" />
                ) : null}
                <ArrowUp className="relative h-5 w-5" aria-hidden="true" />
              </m.button>
            )}
          </AnimatePresence>
        </div>

        <div className="mt-1 flex items-center gap-1.5 px-1.5 text-[10px] text-muted-foreground/70">
          <kbd className="rounded-md border border-border-subtle bg-surface-2/60 px-1.5 py-0.5 font-sans text-[9px] text-muted-foreground">
            Enter
          </kbd>
          <span>برای ارسال</span>
          <span aria-hidden="true">·</span>
          <span>Shift+Enter خط جدید</span>
        </div>
      </m.div>
    </div>
  );
}

export default ChatInput;
