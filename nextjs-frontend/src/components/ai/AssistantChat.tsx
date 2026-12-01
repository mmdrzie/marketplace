'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import Link from 'next/link';
import { m } from 'framer-motion';
import { CircleAlert, Menu, PhoneOff, RotateCcw, Search } from 'lucide-react';
import type { AiFilter, AiStatus } from '@/types/ai';
import { useAssistantStream } from '@/hooks/useAssistantStream';
import { useVoiceSession } from '@/hooks/useVoiceSession';
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion';
import { DUR, EASE } from '@/lib/motion';
import { cn } from '@/lib/utils';
import { AiHero } from './AiHero';
import { ChatInput } from './ChatInput';
import { ChatSidebar, type ChatSummary } from './ChatSidebar';
import { IntentChips } from './IntentChips';
import { MessageAssistant } from './MessageAssistant';
import { MessageUser } from './MessageUser';
import { NeuralCore } from './NeuralCore';
import { ResultCarousel } from './ResultCarousel';
import { SourceTracker } from './SourceTracker';

const BUSY_STATUSES: readonly AiStatus[] = [
  'listening',
  'transcribing',
  'thinking',
  'searching',
  'streaming',
];

const INDEX_KEY = 'td-ai-assistant:conversations';
const DEFAULT_ID = 'default';
const MAX_CONVERSATIONS = 40;

function conversationKey(id: string): string {
  return `td-ai-assistant:conv:${id}`;
}

function newConversation(): ChatSummary {
  return {
    id: `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    title: 'گفتگوی جدید',
    updatedAt: Date.now(),
  };
}

function errorMessage(code?: string): string {
  switch (code) {
    case 'RATE_LIMIT':
      return 'تعداد درخواستها زیاد است؛ لحظهای صبر کنید.';
    case 'NETWORK':
    case 'NETWORK_ERROR':
      return 'اتصال به سرویس دستیار برقرار نشد.';
    case 'TIMEOUT':
    case 'ai_timeout':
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
  const [conversations, setConversations] = useState<ChatSummary[]>([]);
  const [activeId, setActiveId] = useState(DEFAULT_ID);
  const [hydrated, setHydrated] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(true);
  const [liveMode, setLiveMode] = useState(false);
  const [orbExpanded, setOrbExpanded] = useState(false);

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
    clear,
    setStatus,
  } = useAssistantStream({ storageKey: conversationKey(activeId) });

  const reducedMotion = usePrefersReducedMotion();
  const [input, setInput] = useState('');
  const [typingSeq, setTypingSeq] = useState(0);
  const [lastPrompt, setLastPrompt] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const lastPromptRef = useRef('');
  const lastSpokenRef = useRef<string | null>(null);
  const voiceUsedRef = useRef(false);
  const sendRef = useRef<(text: string) => Promise<void>>(async () => {});
  const voiceRef = useRef<ReturnType<typeof useVoiceSession> | null>(null);
  const busyRef = useRef(false);

  // Load the conversation index after mount so SSR markup stays deterministic.
  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      try {
        const raw = window.localStorage.getItem(INDEX_KEY);
        const parsed: unknown = raw ? JSON.parse(raw) : null;
        const valid = Array.isArray(parsed)
          ? parsed.filter(
              (item): item is ChatSummary =>
                Boolean(
                  item &&
                    typeof item === 'object' &&
                    typeof (item as ChatSummary).id === 'string' &&
                    typeof (item as ChatSummary).title === 'string' &&
                    typeof (item as ChatSummary).updatedAt === 'number',
                ),
            )
          : [];
        const list = valid.length > 0 ? valid : [newConversation()];
        setConversations(list);
        setActiveId(list[0].id);
      } catch {
        setConversations([newConversation()]);
      }
      setHydrated(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(INDEX_KEY, JSON.stringify(conversations));
    } catch {
      // storage unavailable — the in-memory list still works
    }
  }, [conversations, hydrated]);

  const handleTranscript = useCallback((text: string) => {
    const trimmed = text.trim();
    if (!trimmed || busyRef.current) return;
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
    continuous: liveMode,
  });
  const busy = BUSY_STATUSES.includes(status);

  useEffect(() => {
    busyRef.current = busy;
  }, [busy]);

  useEffect(() => {
    voiceRef.current = voice;
  }, [voice]);

  useEffect(() => {
    sendRef.current = (text) => send(text, city);
  }, [send, city]);

  useEffect(() => {
    if (status !== 'done' || !assistantText || !voiceUsedRef.current) return;
    if (lastSpokenRef.current === assistantText) return;
    lastSpokenRef.current = assistantText;
    voice.speak(assistantText);
  }, [status, assistantText, voice]);

  useEffect(() => {
    if (status !== 'done') textareaRef.current?.focus();
  }, [status]);

  // Start the call only after `continuous` has reached the voice hook.
  // A synchronous start in the click handler would use the old flag value.
  useEffect(() => {
    if (!liveMode || !voice.supported) return;
    if (
      voice.status === 'idle' ||
      voice.status === 'error' ||
      voice.status === 'interrupted'
    ) {
      void voice.start();
    }
  }, [liveMode, voice.supported, voice.status, voice]);

  const lastMessage = messages[messages.length - 1];
  const alreadyCommitted =
    lastMessage?.role === 'assistant' && lastMessage.content === assistantText;
  const showLiveBubble =
    assistantText.length > 0 && status !== 'idle' && !alreadyCommitted;
  const hasMessages = messages.length > 0 || showLiveBubble;

  useEffect(() => {
    const container = scrollRef.current;
    if (!container) return;
    const nearBottom =
      container.scrollHeight - container.scrollTop - container.clientHeight < 160;
    if (nearBottom || showLiveBubble) {
      container.scrollTop = container.scrollHeight;
    }
  }, [messages.length, assistantText, showLiveBubble, results.length]);

  const touchConversation = useCallback(
    (title?: string) => {
      setConversations((prev) => {
        const current = prev.find((item) => item.id === activeId);
        if (!current) {
          return [
            { id: activeId, title: title ?? 'گفتگوی جدید', updatedAt: Date.now() },
            ...prev,
          ].slice(0, MAX_CONVERSATIONS);
        }
        return prev
          .map((item) =>
            item.id === activeId
              ? { ...item, title: title ?? item.title, updatedAt: Date.now() }
              : item,
          )
          .sort((a, b) => b.updatedAt - a.updatedAt);
      });
    },
    [activeId],
  );

  const handleSend = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || busy || busyRef.current) return;
    busyRef.current = true;
    lastPromptRef.current = trimmed;
    lastSpokenRef.current = null;
    setLastPrompt(trimmed);
    setInput('');
    if (messages.length === 0) touchConversation(trimmed.slice(0, 48));
    else touchConversation();
    try {
      await send(trimmed, city);
    } finally {
      busyRef.current = false;
    }
  };

  const handleInputChange = (value: string) => {
    setInput(value);
    setTypingSeq((sequence) => sequence + 1);
  };

  const handleNewChat = useCallback(() => {
    clear();
    const fresh = newConversation();
    setConversations((prev) => [fresh, ...prev].slice(0, MAX_CONVERSATIONS));
    setActiveId(fresh.id);
    setInput('');
    setLastPrompt('');
    lastPromptRef.current = '';
    voiceUsedRef.current = false;
    setSidebarOpen(false);
    textareaRef.current?.focus();
  }, [clear]);

  const handleSelectConversation = useCallback(
    (id: string) => {
      if (id !== activeId) {
        clear();
        setActiveId(id);
        setInput('');
        setLastPrompt('');
        lastPromptRef.current = '';
        voiceUsedRef.current = false;
      }
      setSidebarOpen(false);
    },
    [activeId, clear],
  );

  const handleDeleteConversation = useCallback(
    (id: string) => {
      try {
        window.localStorage.removeItem(conversationKey(id));
      } catch {
        // ignore unavailable storage
      }
      const remaining = conversations.filter((item) => item.id !== id);
      if (remaining.length === 0) {
        const fresh = newConversation();
        setConversations([fresh]);
        clear();
        setActiveId(fresh.id);
      } else {
        setConversations(remaining);
        if (id === activeId) {
          clear();
          setActiveId(remaining[0].id);
        }
      }
    },
    [activeId, clear, conversations],
  );

  const handleRenameConversation = useCallback((id: string, title: string) => {
    setConversations((prev) =>
      prev.map((item) => (item.id === id ? { ...item, title } : item)),
    );
  }, []);

  const handleFilterSelect = (filter: AiFilter) => {
    setInput(filter.value);
    textareaRef.current?.focus();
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

  const handleLiveToggle = () => {
    if (!voice.supported) return;
    if (liveMode) {
      setLiveMode(false);
      setOrbExpanded(false);
      voice.stop();
    } else {
      setLiveMode(true);
      setOrbExpanded(true);
      voiceUsedRef.current = true;
    }
  };

  const handleRetry = () => {
    const prompt = lastPromptRef.current;
    setStatus('idle');
    if (prompt) void send(prompt, city);
  };

  const fallbackHref = `/search?q=${encodeURIComponent(lastPrompt)}`;

  return (
    <div
      className={cn('flex min-h-0 flex-1 gap-3 lg:pl-[var(--sb-w)]', className)}
      style={{ '--sb-w': sidebarCollapsed ? '60px' : '286px' } as CSSProperties}
    >
      {/* Chat column — first child renders on the right in RTL. */}
      <div className="relative flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* The core is always here — a quiet background for chat, the main
            layer during a live call. It never unmounts or disappears. */}
        <div
          className={cn(
            'absolute inset-0 z-0 flex items-center justify-center overflow-hidden',
            liveMode && !orbExpanded ? 'pointer-events-auto cursor-pointer' : 'pointer-events-none',
          )}
          onClick={liveMode && !orbExpanded ? () => setOrbExpanded(true) : undefined}
          aria-hidden={!liveMode}
        >
          <m.div
            initial={false}
            animate={{
              scale: orbExpanded ? 1.15 : liveMode ? 0.88 : 0.72,
              opacity: orbExpanded ? 0.82 : liveMode ? 0.38 : hasMessages ? 0.26 : 0,
            }}
            transition={reducedMotion ? { duration: 0 } : { duration: DUR.slow, ease: EASE }}
            className="h-[min(64vh,500px)] w-[min(64vh,500px)] max-w-[92vw]"
          >
            <NeuralCore
              state={status}
              voiceStatus={voice.status}
              level={voice.level}
              typing={input.trim().length > 0}
              glassy={orbExpanded}
              detail="hero"
              reducedMotion={reducedMotion}
            />
          </m.div>
        </div>

        <div
          inert={orbExpanded}
          aria-hidden={orbExpanded}
          className={cn(
            'relative z-10 flex min-h-0 flex-1 flex-col transition-all duration-500',
            orbExpanded && 'pointer-events-none blur-[3px] opacity-25',
          )}
        >
        <button
          type="button"
          onClick={() => setSidebarOpen(true)}
          aria-label="باز کردن لیست گفتگوها"
          className="absolute right-1 top-1 z-20 flex h-9 w-9 items-center justify-center rounded-xl border border-border-subtle bg-surface-2/70 text-muted-foreground backdrop-blur-sm hover:border-amber/40 hover:text-amber focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber lg:hidden"
        >
          <Menu className="h-4 w-4" aria-hidden="true" />
        </button>

        <div
          ref={scrollRef}
          className="ai-scroll relative z-10 min-h-0 flex-1 overflow-y-auto overscroll-contain px-1 py-3"
        >
          {!hasMessages ? (
            <div className="flex min-h-full items-start justify-center pb-4 pt-2">
              <AiHero
                state={status}
                voiceStatus={voice.status}
                level={voice.level}
                typing={input.trim().length > 0}
                typingPulse={typingSeq}
                showOrb={!liveMode}
                reducedMotion={reducedMotion}
              />
            </div>
          ) : (
            <div
              role="log"
              aria-label="گفتگو با دستیار"
              aria-live="polite"
              aria-relevant="additions text"
              aria-busy={busy}
              className="space-y-5"
            >
              {messages.map((message, index) =>
                message.role === 'user' ? (
                  <MessageUser key={index} message={message} reducedMotion={reducedMotion} />
                ) : (
                  <MessageAssistant
                    key={index}
                    message={message}
                    reducedMotion={reducedMotion}
                    sourceCount={sources.filter((source) => source.state === 'done').length}
                    hasResults={results.length > 0}
                  />
                ),
              )}

              {showLiveBubble ? (
                <MessageAssistant
                  message={{ role: 'assistant', content: assistantText }}
                  streaming={status === 'streaming'}
                  reducedMotion={reducedMotion}
                  live
                  state={status}
                  voiceStatus={voice.status}
                  level={voice.level}
                />
              ) : null}

              {busy && sources.length > 0 ? (
                <m.div
                  initial={reducedMotion ? false : { opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={reducedMotion ? { duration: 0 } : { duration: DUR.base, ease: EASE }}
                >
                  <SourceTracker sources={sources} reducedMotion={reducedMotion} className="max-w-md" />
                </m.div>
              ) : null}

              <div
                hidden={status !== 'error'}
                inert={status !== 'error'}
                aria-hidden={status !== 'error'}
              >
                <div role="alert" className="rounded-2xl border border-destructive/30 bg-destructive/5 p-4">
                  <div className="flex items-start gap-2.5">
                    <CircleAlert
                      className="mt-0.5 h-4 w-4 shrink-0 text-destructive"
                      aria-hidden="true"
                    />
                    <div className="flex-1">
                      <p className="text-sm text-foreground">{errorMessage(error?.code)}</p>
                      {error?.fallback ? (
                        <p className="mt-1 text-xs text-muted-foreground">{error.fallback}</p>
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

              {filters.length > 0 && !busy ? (
                <IntentChips
                  filters={filters}
                  onSelect={handleFilterSelect}
                  reducedMotion={reducedMotion}
                />
              ) : null}

              <ResultCarousel items={results} reducedMotion={reducedMotion} />
            </div>
          )}
        </div>

        <ChatInput
          value={input}
          onChange={handleInputChange}
          onSend={handleSend}
          busy={busy}
          onStop={stop}
          voiceStatus={voice.status}
          voiceSupported={voice.supported}
          onVoiceToggle={handleVoiceToggle}
          voiceLevel={voice.level}
          liveMode={liveMode}
          onLiveToggle={handleLiveToggle}
          onOrbFocus={() => setOrbExpanded(true)}
          textareaRef={textareaRef}
          reducedMotion={reducedMotion}
        />
        </div>

        {orbExpanded ? (
          <>
            <button
              type="button"
              onClick={() => setOrbExpanded(false)}
              aria-label="نمایش چت"
              className="absolute inset-0 z-20 h-full w-full cursor-pointer bg-transparent"
            />
            <div className="absolute inset-x-0 bottom-6 z-30 flex justify-center">
              <button
                type="button"
                onClick={handleLiveToggle}
                aria-label="پایان مکالمه زنده"
                title="پایان مکالمه زنده"
                className="flex h-11 w-11 items-center justify-center rounded-full border border-destructive/40 bg-destructive/10 text-destructive shadow-lg backdrop-blur-sm transition-transform hover:scale-105 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber"
              >
                <PhoneOff className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </>
        ) : null}
      </div>

      {/* Left rail — last child renders on the left in RTL. */}
      <ChatSidebar
        conversations={conversations}
        activeId={activeId}
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        onSelect={handleSelectConversation}
        onNew={handleNewChat}
        onDelete={handleDeleteConversation}
        onRename={handleRenameConversation}
        collapsed={sidebarCollapsed}
        onCollapsedChange={setSidebarCollapsed}
        dimmed={orbExpanded}
        busy={busy}
        reducedMotion={reducedMotion}
      />

    </div>
  );
}

export default AssistantChat;
