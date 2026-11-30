'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { m } from 'framer-motion';
import { CircleAlert, RotateCcw, Search } from 'lucide-react';
import type { AiFilter, AiStatus } from '@/types/ai';
import { useAssistantStream } from '@/hooks/useAssistantStream';
import { useVoiceSession } from '@/hooks/useVoiceSession';
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion';
import { DUR, EASE } from '@/lib/motion';
import { cn } from '@/lib/utils';
import { ChatInput } from './ChatInput';
import { EmptyHero } from './EmptyHero';
import { IntentChips } from './IntentChips';
import { MessageAssistant } from './MessageAssistant';
import { MessageUser } from './MessageUser';
import { ResultCarousel } from './ResultCarousel';
import { SourceTracker } from './SourceTracker';

const BUSY_STATUSES: readonly AiStatus[] = [
  'listening',
  'transcribing',
  'thinking',
  'searching',
  'streaming',
];

function errorMessage(code?: string): string {
  switch (code) {
    case 'RATE_LIMIT':
      return 'تعداد درخواستها زیاد است؛ لحظهای صبر کنید.';
    case 'NETWORK':
    case 'NETWORK_ERROR':
      return 'اتصال به سرویس دستیار برقرار نشد.';
    case 'TIMEOUT':
      return 'پاسخ دستیار در زمان مقرر آماده نشد.';
    default:
      return 'پاسخ دستیار در دسترس نیست. میتوانید دوباره تلاش کنید.';
  }
}

export interface AssistantChatProps {
  city?: string;
  className?: string;
}

export function AssistantChat({ city, className }: AssistantChatProps) {
  const {
    messages,
    assistantText,
    status,
    filters,
    sources,
    results,
    error,
    send,
    stop,
    setStatus,
  } = useAssistantStream();

  const reducedMotion = usePrefersReducedMotion();
  const [input, setInput] = useState('');
  const [lastPrompt, setLastPrompt] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const lastPromptRef = useRef('');
  const lastSpokenRef = useRef<string | null>(null);
  const voiceUsedRef = useRef(false);
  const sendRef = useRef<(text: string) => Promise<void>>(async () => {});
  const voiceRef = useRef<ReturnType<typeof useVoiceSession> | null>(null);

  const handleTranscript = useCallback((text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    lastPromptRef.current = trimmed;
    lastSpokenRef.current = null;
    voiceUsedRef.current = true;
    setLastPrompt(trimmed);
    setInput('');
    void sendRef.current(trimmed);
  }, []);

  const handleUserSpeech = useCallback(() => {
    voiceRef.current?.cancelSpeech();
  }, []);

  const voice = useVoiceSession({
    onTranscript: handleTranscript,
    onUserSpeech: handleUserSpeech,
  });

  useEffect(() => {
    voiceRef.current = voice;
  }, [voice]);

  useEffect(() => {
    sendRef.current = (text) => send(text, city);
  }, [send, city]);

  // Read the answer aloud only when the conversation was started by voice.
  useEffect(() => {
    if (status !== 'done' || !assistantText || !voiceUsedRef.current) return;
    if (lastSpokenRef.current === assistantText) return;
    lastSpokenRef.current = assistantText;
    voice.speak(assistantText);
  }, [status, assistantText, voice]);

  useEffect(() => {
    if (status === 'done') textareaRef.current?.focus();
  }, [status]);

  const busy = BUSY_STATUSES.includes(status);
  const lastMessage = messages[messages.length - 1];
  const alreadyCommitted =
    lastMessage?.role === 'assistant' && lastMessage.content === assistantText;
  const showLiveBubble =
    assistantText.length > 0 && status !== 'idle' && !alreadyCommitted;
  const hasMessages = messages.length > 0 || showLiveBubble;

  const handleSend = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || busy) return;
    lastPromptRef.current = trimmed;
    lastSpokenRef.current = null;
    setLastPrompt(trimmed);
    setInput('');
    await send(trimmed, city);
  };

  const handlePick = (text: string) => {
    setInput(text);
    textareaRef.current?.focus();
  };

  const handleFilterSelect = (filter: AiFilter) => {
    handlePick(filter.value);
  };

  const handleVoiceToggle = () => {
    if (!voice.supported) return;
    if (
      voice.status === 'idle' ||
      voice.status === 'error' ||
      voice.status === 'interrupted'
    ) {
      voiceUsedRef.current = true;
    }
    void voice.toggle();
  };

  const handleRetry = () => {
    const prompt = lastPromptRef.current;
    setStatus('idle');
    if (prompt) void send(prompt, city);
  };

  const fallbackHref = `/search?q=${encodeURIComponent(lastPrompt)}`;

  return (
    <div className={cn('flex flex-1 flex-col gap-4', className)}>
      <EmptyHero
        collapsed={hasMessages}
        state={status}
        voiceStatus={voice.status}
        level={voice.level}
        onPick={handlePick}
        disabled={busy}
        reducedMotion={reducedMotion}
      />

      <div className="flex flex-1 flex-col gap-4">
        <div
          role="log"
          aria-label="گفتگو با دستیار"
          aria-live="polite"
          aria-relevant="additions text"
          aria-busy={busy}
          className="flex-1 space-y-4"
        >
          {messages.map((message, index) =>
            message.role === 'user' ? (
              <MessageUser key={index} message={message} />
            ) : (
              <MessageAssistant
                key={index}
                message={message}
                reducedMotion={reducedMotion}
              />
            ),
          )}

          {showLiveBubble ? (
            <MessageAssistant
              message={{ role: 'assistant', content: assistantText }}
              streaming={status === 'streaming'}
              reducedMotion={reducedMotion}
            />
          ) : null}

          <div
            hidden={status !== 'error'}
            inert={status !== 'error'}
            aria-hidden={status !== 'error'}
          >
            <div
              role="alert"
              className="rounded-2xl border border-destructive/30 bg-destructive/5 p-4"
            >
              <div className="flex items-start gap-2.5">
                <CircleAlert
                  className="mt-0.5 h-4 w-4 shrink-0 text-destructive"
                  aria-hidden="true"
                />
                <div className="flex-1">
                  <p className="text-sm text-foreground">
                    {errorMessage(error?.code)}
                  </p>
                  {error?.fallback ? (
                    <p className="mt-1 text-xs text-muted-foreground">
                      {error.fallback}
                    </p>
                  ) : null}
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleRetry}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-amber/30 bg-amber/10 px-3 py-1.5 text-xs font-medium text-amber hover:bg-amber/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber"
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      تلاش مجدد
                    </button>
                    {lastPrompt ? (
                      <Link
                        href={fallbackHref}
                        className="inline-flex items-center gap-1.5 rounded-xl px-2 py-1.5 text-xs text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber"
                      >
                        <Search className="h-3.5 w-3.5" aria-hidden="true" />
                        جستجوی معمولی
                      </Link>
                    ) : null}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {filters.length > 0 || sources.length > 0 ? (
          <m.div
            className="space-y-3"
            initial={reducedMotion ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={
              reducedMotion ? { duration: 0 } : { duration: DUR.base, ease: EASE }
            }
          >
            <IntentChips
              filters={filters}
              onSelect={handleFilterSelect}
              reducedMotion={reducedMotion}
            />
            <SourceTracker
              sources={sources}
              reducedMotion={reducedMotion}
            />
          </m.div>
        ) : null}

        <ResultCarousel items={results} reducedMotion={reducedMotion} />
      </div>

      <ChatInput
        value={input}
        onChange={setInput}
        onSend={handleSend}
        busy={busy}
        onStop={stop}
        voiceStatus={voice.status}
        voiceSupported={voice.supported}
        onVoiceToggle={handleVoiceToggle}
        voiceLevel={voice.level}
        textareaRef={textareaRef}
        reducedMotion={reducedMotion}
      />
    </div>
  );
}

export default AssistantChat;
