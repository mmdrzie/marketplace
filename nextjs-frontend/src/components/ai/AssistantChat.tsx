'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import Link from 'next/link';
import { m } from 'framer-motion';
import { CircleAlert, Menu, Orbit, RotateCcw, Search } from 'lucide-react';
import type { AiFilter, AiStatus } from '@/types/ai';
import { useAssistantStream } from '@/hooks/useAssistantStream';
import { useVoiceSession } from '@/hooks/useVoiceSession';
import { useServerVoiceInput } from '@/hooks/useServerVoiceInput';
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion';
import { DUR, EASE } from '@/lib/motion';
import { cn } from '@/lib/utils';
import {
  readCillaVoice,
  writeCillaVoice,
  type CillaVoiceId,
} from '@/lib/cillaVoice';
import {
  readVoiceInputEngine,
  writeVoiceInputEngine,
  type VoiceInputEngine,
} from '@/lib/voiceEngine';
import { speechTail } from '@/lib/assistantSpeech';
import { findSpeechBoundary, speechChunk } from '@/lib/speechChunker';
import type { VoiceCallState } from '@/lib/voiceCallState';
import { ChatInput } from './ChatInput';
import { ChatSidebar, type ChatSummary } from './ChatSidebar';
import { IntentChips } from './IntentChips';
import { MessageAssistant } from './MessageAssistant';
import { MessageUser } from './MessageUser';
import { NeuralCore } from './NeuralCore';
import { PreparationDialog } from './PreparationDialog';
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
/**
 * How long a sentence that ends at the current end of the stream waits for
 * more text before it is spoken. Short enough to start speech quickly, long
 * enough not to cut a sentence that is still being typed.
 */
const SPEECH_SETTLE_MS = 220;
/**
 * While the first sentence is still being streamed, allow a shorter first
 * clause so Cilla can start speaking before a very long Persian sentence ends.
 */
const FIRST_SPEECH_CHUNK_CHARS = 140;
/**
 * Let the TTS effect publish `speaking` before the server voice loop re-opens.
 * Without this window the microphone could catch the first syllable of the
 * assistant's own answer.
 */
const SERVER_VOICE_RESUME_DELAY_MS = 650;
/**
 * Some browsers never fire `onend` for speech synthesis. Without a bound, the
 * hands-free loop would stay paused forever after the first answer.
 */
const SERVER_VOICE_SPEECH_WATCHDOG_MS = 25_000;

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
  const [orbOnTop, setOrbOnTop] = useState(false);
  const [pageHidden, setPageHidden] = useState(false);
  /** Hands-free server mode uses the local Persian voice for answers. */
  const [handsFreeSpeech, setHandsFreeSpeech] = useState(false);
  /** Auto by default: browser Web Speech when usable, server otherwise. */
  const [voiceEngine, setVoiceEngine] = useState<VoiceInputEngine>('auto');
  const [voiceId, setVoiceId] = useState<CillaVoiceId>(() => readCillaVoice());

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
    finalizedTurnId,
    turnId,
  } = useAssistantStream({ storageKey: conversationKey(activeId) });

  const reducedMotion = usePrefersReducedMotion();
  const [input, setInput] = useState('');
  const [typingSeq, setTypingSeq] = useState(0);
  const [lastPrompt, setLastPrompt] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const lastPromptRef = useRef('');
  /** Character offset already spoken for the current turn (incremental TTS). */
  const spokenCharsRef = useRef(0);
  const speechTurnRef = useRef<number | null>(null);
  const abandonedTurnRef = useRef<number | null>(null);
  const turnIdRef = useRef(0);
  /** Pending settle timer for a sentence at the current end of the stream. */
  const settleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Dev-only timing: when the turn's first speech chunk was handed to TTS. */
  const speechTimingRef = useRef<{ turn: number; startedAt: number; firstPieceAt: number | null }>(
    { turn: 0, startedAt: 0, firstPieceAt: null },
  );
  const lastResumeRef = useRef(0);
  const voiceUsedRef = useRef(false);
  /** Channel of the most recent user turn, preserved across retries. */
  const lastModeRef = useRef<'text' | 'voice'>('text');
  const sendRef = useRef<(text: string) => Promise<void>>(async () => {});
  const voiceRef = useRef<ReturnType<typeof useVoiceSession> | null>(null);
  const busyRef = useRef(false);
  /** Delayed re-arm of the continuous server loop after an answer. */
  const serverResumeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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

  // Read the persisted engine after mount so SSR and the first client render
  // agree. The default is the server path, which behaves the same everywhere.
  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) setVoiceEngine(readVoiceInputEngine());
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleVoiceChange = useCallback((next: CillaVoiceId) => {
    setVoiceId(next);
    writeCillaVoice(next);
    // Applies to the next finalized answer; never interrupts current audio.
    voiceRef.current?.setVoice(next);
  }, []);

  const handleTranscript = useCallback((text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    // A voice utterance may arrive while the previous answer is still
    // streaming (the user interrupted it). It is a real new turn: claim the
    // send slot synchronously and let `send()` abort the old request.
    busyRef.current = true;
    lastPromptRef.current = trimmed;
    lastModeRef.current = 'voice';
    // A newer conversational turn invalidates any synthesis still in flight.
    abandonedTurnRef.current = turnIdRef.current;
    voiceRef.current?.cancelSpeech();
    voiceUsedRef.current = true;
    setLastPrompt(trimmed);
    setInput('');
    void sendRef.current(trimmed);
  }, []);

  const handleUserSpeech = useCallback(() => {
    // The voice hook stops playback and keeps recognition alive. Mark the
    // current answer as abandoned so its remaining text is never spoken.
    abandonedTurnRef.current = turnIdRef.current;
  }, []);

  const voice = useVoiceSession({
    onTranscript: handleTranscript,
    onUserSpeech: handleUserSpeech,
    continuous: liveMode,
    cilla: liveMode || handsFreeSpeech,
    voice: voiceId,
  });

  const browserVoiceChecked = voice.supported || voice.error !== null;
  const browserVoiceUnusable =
    browserVoiceChecked &&
    (!voice.supported ||
      voice.error?.code === 'service-unavailable' ||
      voice.error?.code === 'language-unsupported' ||
      voice.error?.code === 'network' ||
      voice.error?.code === 'start-failed' ||
      voice.error?.code === 'recognition-ended');
  const serverVoiceEnabled =
    voiceEngine === 'server' ||
    (voiceEngine === 'auto' && browserVoiceUnusable);
  const serverVoice = useServerVoiceInput({
    onTranscript: handleTranscript,
    enabled: serverVoiceEnabled,
  });
  const serverVoiceActive = serverVoice.supported && serverVoiceEnabled;
  const inputVoiceSupported =
    voiceEngine === 'browser'
      ? voice.supported
      : voice.supported && !serverVoiceActive;

  const busy = BUSY_STATUSES.includes(status);
  // Stable primitives/callbacks: the `voice` object itself is recreated on
  // every render and must never be used as an effect dependency.
  const setEngineVoice = voice.setVoice;
  const voiceStatus = voice.status;
  const voiceSupported = voice.supported;
  const voiceResume = voice.resume;
  const voiceSpeak = voice.speak;
  const voiceError = voice.error;
  const setCallState = voice.setCallState;
  const partialTranscript = voice.partialTranscript;
  const voiceHint = voice.inputHint;
  const serverVoiceStatus = serverVoice.status;
  const serverVoicePause = serverVoice.pause;
  const serverVoiceResume = serverVoice.resume;
  const serverCallActive =
    handsFreeSpeech && serverVoice.status !== 'error';
  const callActive = liveMode || serverCallActive;

  // Applied whenever the persisted selection changes (including after
  // hydration), without touching playback already in progress.
  useEffect(() => {
    setEngineVoice(voiceId);
  }, [voiceId, setEngineVoice]);

  useEffect(() => {
    turnIdRef.current = turnId;
  }, [turnId]);

  useEffect(() => {
    busyRef.current = busy;
  }, [busy]);

  useEffect(() => {
    const update = () => setPageHidden(document.hidden);
    update();
    document.addEventListener('visibilitychange', update);
    return () => document.removeEventListener('visibilitychange', update);
  }, []);

  const clearServerResume = useCallback(() => {
    if (serverResumeTimerRef.current !== null) {
      clearTimeout(serverResumeTimerRef.current);
      serverResumeTimerRef.current = null;
    }
  }, []);

  // Hands-free server mode: the microphone is paused while the assistant is
  // thinking or speaking, then re-armed automatically after the answer. A
  // short delay lets the TTS effect move the voice session to `speaking`
  // first, so the mic never records the assistant's own voice.
  useEffect(() => {
    if (!serverVoiceActive) return;
    if (busy || pageHidden) {
      clearServerResume();
      serverVoicePause();
      return;
    }
    if (voiceStatus === 'speaking') {
      serverVoicePause();
      if (serverResumeTimerRef.current === null) {
        serverResumeTimerRef.current = setTimeout(() => {
          serverResumeTimerRef.current = null;
          if (busyRef.current) return;
          // A stuck synthesis must not park the microphone forever.
          if (voiceRef.current?.status === 'speaking') {
            voiceRef.current.cancelSpeech();
          }
          if (typeof document !== 'undefined' && document.hidden) return;
          serverVoiceResume();
        }, SERVER_VOICE_SPEECH_WATCHDOG_MS);
      }
      return clearServerResume;
    }
    if (serverVoiceStatus !== 'waiting') return;
    clearServerResume();
    serverResumeTimerRef.current = setTimeout(() => {
      serverResumeTimerRef.current = null;
      if (busyRef.current) return;
      if (voiceRef.current?.status === 'speaking') return;
      if (typeof document !== 'undefined' && document.hidden) return;
      serverVoiceResume();
    }, SERVER_VOICE_RESUME_DELAY_MS);
    return clearServerResume;
  }, [
    serverVoiceActive,
    busy,
    voiceStatus,
    pageHidden,
    serverVoiceStatus,
    clearServerResume,
    serverVoicePause,
    serverVoiceResume,
  ]);

  useEffect(
    () => () => {
      if (serverResumeTimerRef.current !== null) {
        clearTimeout(serverResumeTimerRef.current);
        serverResumeTimerRef.current = null;
      }
    },
    [],
  );

  useEffect(() => {
    voiceRef.current = voice;
  }, [voice]);

  useEffect(() => {
    sendRef.current = (text) => send(text, city, { mode: 'voice' });
  }, [send, city]);

  // Incremental TTS: speak each stable sentence as soon as the SSE stream
  // completes it, then the finalized tail. Never replay or speak an abandoned
  // (interrupted / failed) turn.
  useEffect(() => {
    // A new render supersedes any pending settle timer.
    if (settleTimerRef.current !== null) {
      clearTimeout(settleTimerRef.current);
      settleTimerRef.current = null;
    }
    if (!voiceUsedRef.current || turnId === 0) return;
    if (speechTurnRef.current !== turnId) {
      speechTurnRef.current = turnId;
      spokenCharsRef.current = 0;
      speechTimingRef.current = {
        turn: turnId,
        startedAt: performance.now(),
        firstPieceAt: null,
      };
    }
    if (abandonedTurnRef.current === turnId) return;
    if (status === 'error') {
      abandonedTurnRef.current = turnId;
      voiceRef.current?.cancelSpeech();
      return;
    }
    if (status === 'done' && finalizedTurnId !== null && finalizedTurnId !== turnId) return;

    const isFinal = status === 'done' && finalizedTurnId === turnId;
    const pieces: string[] = [];
    let from = spokenCharsRef.current;
    let provisionalEnd: number | null = null;

    // Speak every completed sentence immediately. A terminator at the very end
    // of the received text is provisional: it gets a short settle window so a
    // stream that is still typing the same sentence is not cut, but speech no
    // longer waits for the final `done` event.
    for (;;) {
      const firstClause = from === 0 && !isFinal;
      const boundary = findSpeechBoundary(assistantText, from, {
        allowTrailing: isFinal,
        ...(firstClause
          ? { maxChars: FIRST_SPEECH_CHUNK_CHARS, requireClause: true }
          : {}),
      });
      if (!boundary) break;
      if (boundary.provisional && !isFinal) {
        provisionalEnd = boundary.end;
        break;
      }
      const chunk = speechChunk(assistantText, from, boundary);
      if (chunk) pieces.push(chunk);
      from = boundary.end;
      spokenCharsRef.current = boundary.end;
    }

    if (isFinal) {
      const tail = speechTail(assistantText, spokenCharsRef.current);
      if (tail) pieces.push(tail);
      spokenCharsRef.current = assistantText.length;
    }

    pieces.forEach((piece, index) => {
      const timing = speechTimingRef.current;
      if (timing.turn === turnId && timing.firstPieceAt === null) {
        timing.firstPieceAt = performance.now();
        if (process.env.NODE_ENV === 'development') {
          console.debug('[voice-tts] first-chunk', {
            turn: turnId,
            ms: Math.round(timing.firstPieceAt - timing.startedAt),
            len: piece.length,
          });
        }
      }
      voiceSpeak(piece, true, isFinal && index === pieces.length - 1);
    });

    if (provisionalEnd !== null && !isFinal) {
      settleTimerRef.current = setTimeout(() => {
        settleTimerRef.current = null;
        if (turnIdRef.current !== turnId) return;
        if (abandonedTurnRef.current === turnId) return;
        const boundary = findSpeechBoundary(assistantText, spokenCharsRef.current, {
          allowTrailing: true,
          ...(spokenCharsRef.current === 0
            ? { maxChars: FIRST_SPEECH_CHUNK_CHARS, requireClause: true }
            : {}),
        });
        if (!boundary) return;
        const chunk = speechChunk(assistantText, spokenCharsRef.current, boundary);
        if (!chunk) return;
        spokenCharsRef.current = boundary.end;
        voiceSpeak(chunk, true, false);
      }, SPEECH_SETTLE_MS);
    }
  }, [assistantText, status, finalizedTurnId, turnId, voiceSpeak]);

  useEffect(
    () => () => {
      if (settleTimerRef.current !== null) {
        clearTimeout(settleTimerRef.current);
        settleTimerRef.current = null;
      }
    },
    [],
  );

  // Keep the consolidated call state in sync with the assistant stream, while
  // letting the voice input state win: a user who is speaking/transcribing is
  // never presented as merely "listening" or "processing".
  useEffect(() => {
    if (!liveMode) return;
    const next: VoiceCallState =
      voiceStatus === 'transcribing'
        ? 'user_speaking'
        : voiceStatus === 'speaking'
          ? 'assistant_speaking'
          : voiceStatus === 'error' || voiceStatus === 'unsupported'
            ? 'error'
            : status === 'thinking' || status === 'searching' || status === 'streaming'
              ? 'processing'
              : status === 'error'
                ? 'error'
                : 'listening';
    setCallState(next);
  }, [status, liveMode, voiceStatus, setCallState]);

  useEffect(() => {
    if (status !== 'done') textareaRef.current?.focus();
  }, [status]);

  // Start the call only after `continuous` has reached the voice hook.
  // The bulk of the startup happens synchronously inside the button click via
  // `beginCall()`; this effect only recovers from an unexpected idle/error.
  useEffect(() => {
    if (!liveMode || !voiceSupported || voiceError) return;
    if (voiceStatus === 'idle' || voiceStatus === 'error' || voiceStatus === 'interrupted') {
      // Cooldown prevents an error/status oscillation from restarting the
      // microphone on every render.
      const now = performance.now();
      if (now - lastResumeRef.current > 400) {
        lastResumeRef.current = now;
        void voiceResume();
      }
    }
  }, [liveMode, voiceSupported, voiceStatus, voiceResume, voiceError]);

  const lastMessage = messages[messages.length - 1];
  const alreadyCommitted =
    lastMessage?.role === 'assistant' && lastMessage.content === assistantText;
  const showLiveTranscript =
    partialTranscript.trim().length > 0 &&
    (liveMode || voiceStatus === 'listening' || voiceStatus === 'transcribing');
  const showLiveBubble =
    assistantText.length > 0 &&
    status !== 'idle' &&
    !alreadyCommitted &&
    !showLiveTranscript;
  const hasMessages = messages.length > 0 || showLiveBubble || showLiveTranscript;
  // When the local TTS engine failed, speech falls back to the browser; don't
  // hand the orb a silent analyser (the boundary-level meter is used instead).
  const speechAnalyser = voice.cillaStatus === 'error' ? null : voice.speechAnalyser;
  const preparationOpen =
    (liveMode || handsFreeSpeech) && voice.cillaStatus === 'loading';
  const preparationPercent = voice.cillaProgress?.percent ?? null;

  useEffect(() => {
    const container = scrollRef.current;
    if (!container) return;
    const nearBottom =
      container.scrollHeight - container.scrollTop - container.clientHeight < 160;
    if (nearBottom || showLiveBubble || showLiveTranscript) {
      container.scrollTop = container.scrollHeight;
    }
  }, [
    messages.length,
    assistantText,
    showLiveBubble,
    showLiveTranscript,
    partialTranscript,
    results.length,
    liveMode,
  ]);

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
    lastModeRef.current = 'text';
    abandonedTurnRef.current = turnIdRef.current;
    voiceRef.current?.cancelSpeech();
    setLastPrompt(trimmed);
    setInput('');
    if (messages.length === 0) touchConversation(trimmed.slice(0, 48));
    else touchConversation();
    try {
      await send(trimmed, city, { mode: 'text' });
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

  const handleServerVoiceToggle = () => {
    if (!serverVoice.supported) return;
    // `handsFreeSpeech` turns true on the first tap, so a second tap cancels a
    // pending getUserMedia instead of starting a second stream. `start()` and
    // `stop()` are used directly because `toggle()` would start again while
    // the status is still idle during the permission prompt.
    const active =
      handsFreeSpeech && serverVoice.status !== 'error';
    if (active) {
      setHandsFreeSpeech(false);
      voiceRef.current?.cancelSpeech();
      void serverVoice.stop();
      return;
    }
    voiceUsedRef.current = true;
    // A new hands-free conversation starts quietly.
    voiceRef.current?.cancelSpeech();
    setHandsFreeSpeech(true);
    // Must run inside the click gesture: unlocks output audio and starts
    // loading the local Persian voice for the answers.
    voice.prepareSpeech();
    void serverVoice.start();
  };

  const handleLiveToggle = () => {
    if (!voice.supported) return;
    if (liveMode) {
      setOrbOnTop(false);
      setLiveMode(false);
      voice.stop();
    } else {
      // Synchronous, inside the click: unlocks Web Audio for local speech and
      // starts loading the Cilla Mini checkpoint from this origin.
      voice.prepareSpeech();
      // `beginCall()` clears the manual-stop latch and starts recognition
      // synchronously from this gesture, before React re-renders with the new
      // `continuous` value.
      voice.beginCall();
      setOrbOnTop(true);
      setLiveMode(true);
      setSidebarOpen(false);
      voiceUsedRef.current = true;
    }
  };

  const handleVoiceEngineChange = (next: VoiceInputEngine) => {
    if (next === voiceEngine) return;
    // Never leave two microphones capturing while the path changes.
    if (serverVoice.status !== 'idle') void serverVoice.stop();
    if (liveMode) {
      setLiveMode(false);
      setOrbOnTop(false);
      voice.stop();
    } else if (voice.status !== 'idle' && voice.status !== 'unsupported') {
      voice.stop();
    }
    setHandsFreeSpeech(false);
    voiceRef.current?.cancelSpeech();
    setVoiceEngine(next);
    writeVoiceInputEngine(next);
  };

  /**
   * One call button for both engines: server mode runs the continuous Vosk
   * loop, browser mode runs the Web Speech live call. Browsers without Web
   * Speech still get a working call button through the server path.
   */
  const handleCallToggle = () => {
    if (serverVoiceActive) {
      handleServerVoiceToggle();
      return;
    }
    if (!voice.supported && serverVoice.supported) {
      handleServerVoiceToggle();
      return;
    }
    handleLiveToggle();
  };

  const handleRetry = () => {
    const prompt = lastPromptRef.current;
    setStatus('idle');
    if (prompt) {
      void send(prompt, city, {
        retry: true,
        mode: lastModeRef.current,
      });
    }
  };

  const fallbackHref = `/search?q=${encodeURIComponent(lastPrompt)}`;

  return (
    <div
      className={cn(
        'relative flex min-h-0 flex-1 gap-3 lg:pl-[var(--sb-w)]',
        className,
      )}
      style={{ '--sb-w': sidebarCollapsed ? '60px' : '286px' } as CSSProperties}
    >
      {/* Chat column — first child renders on the right in RTL. */}
      <div className="relative flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* The same orb instance is always mounted. The chat layer covers it
            after the first message; during a call the orb sits above the chat. */}
        <div
          className={cn(
            'pointer-events-none absolute inset-x-0 top-0 flex justify-center pt-11 sm:pt-14',
            orbOnTop ? 'z-40' : 'z-20',
          )}
        >
          <m.div
            data-orb-stage="true"
            data-orb-layer={orbOnTop ? 'above-chat' : 'below-chat'}
            className="pointer-events-auto relative h-80 w-80 sm:h-96 sm:w-96"
            animate={reducedMotion ? undefined : { y: [0, -8, 0] }}
            transition={
              reducedMotion ? undefined : { duration: 6, repeat: Infinity, ease: 'easeInOut' }
            }
          >
            <NeuralCore
              state={status}
              voiceStatus={voice.status}
              level={voice.level}
              typing={input.trim().length > 0}
              typingPulse={typingSeq}
              detail="hero"
              reducedMotion={reducedMotion}
              micAnalyser={voice.micAnalyser}
              speechAnalyser={speechAnalyser}
            />
          </m.div>
        </div>

        <div
          className={cn(
            'relative z-30 flex min-h-0 flex-1 flex-col transition-[filter] duration-300 ease-out',
            orbOnTop && 'blur-[2px]',
            hasMessages || orbOnTop ? 'pointer-events-auto' : 'pointer-events-none',
          )}
        >
        <button
          type="button"
          onClick={() => setSidebarOpen(true)}
          aria-label="باز کردن لیست گفتگوها"
          className="pointer-events-auto absolute right-1 top-1 z-20 flex h-9 w-9 items-center justify-center rounded-xl border border-border-subtle bg-surface-2/70 text-muted-foreground backdrop-blur-sm hover:border-amber/40 hover:text-amber focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber lg:hidden"
        >
          <Menu className="h-4 w-4" aria-hidden="true" />
        </button>

        <div
          ref={scrollRef}
          className="ai-scroll relative z-10 min-h-0 flex-1 overflow-y-auto overscroll-contain px-1 py-3"
        >
          {hasMessages ? (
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
                />
              ) : null}

              {showLiveTranscript ? (
                <MessageUser
                  key="live-transcript"
                  message={{ role: 'user', content: partialTranscript }}
                  reducedMotion={reducedMotion}
                  live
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
          ) : null}
        </div>

        </div>

        {orbOnTop ? (
          <button
            type="button"
            onClick={() => setOrbOnTop(false)}
            aria-label="نمایش چت"
            className="absolute inset-0 z-[35] h-full w-full cursor-pointer bg-transparent"
          />
        ) : null}

        <div className="relative z-50 flex justify-center pb-2">
          <button
            type="button"
            onClick={() => setOrbOnTop((value) => !value)}
            aria-label={orbOnTop ? 'نمایش چت' : 'نمایش اورب'}
            title={orbOnTop ? 'نمایش چت' : 'نمایش اورب'}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-amber/30 text-amber transition-colors hover:border-amber/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber"
          >
            <Orbit className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="relative z-50">
          <ChatInput
            value={input}
            onChange={handleInputChange}
            onSend={handleSend}
            busy={busy}
            onStop={stop}
            voiceStatus={voice.status}
            voiceSupported={inputVoiceSupported}
            voiceRecognitionStarted={voice.recognitionStarted}
            voiceError={voiceError}
            voiceHint={voiceHint}
            onVoiceToggle={handleVoiceToggle}
            voiceLevel={inputVoiceSupported ? voice.level : serverVoice.level}
            serverVoiceSupported={serverVoice.supported}
            serverVoiceStatus={serverVoice.status}
            serverVoiceError={serverVoice.error}
            serverVoiceHint={serverVoice.hint}
            onServerVoiceToggle={handleServerVoiceToggle}
            voiceEngine={voiceEngine}
            onVoiceEngineChange={handleVoiceEngineChange}
            liveMode={liveMode}
            callActive={callActive}
            handsFree={handsFreeSpeech}
            onLiveToggle={handleCallToggle}
            ttsStatus={liveMode || handsFreeSpeech ? voice.cillaStatus : 'idle'}
            voiceId={voiceId}
            onVoiceChange={handleVoiceChange}
            textareaRef={textareaRef}
            reducedMotion={reducedMotion}
          />
        </div>

        {liveMode && partialTranscript.trim().length > 0 ? (
          <div className="pointer-events-none absolute inset-x-0 bottom-24 z-[45] flex justify-center px-6">
            <p
              dir="rtl"
              data-testid="orb-transcript"
              className="line-clamp-3 max-w-md rounded-2xl border border-border-subtle bg-card/90 px-4 py-2 text-center text-sm leading-7 text-foreground shadow-lg backdrop-blur-sm"
            >
              <span className="mb-0.5 block text-[10px] font-medium text-muted-foreground">
                در حال شنیدن…
              </span>
              {partialTranscript}
            </p>
          </div>
        ) : null}
      </div>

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
        busy={busy}
        reducedMotion={reducedMotion}
      />

      <PreparationDialog
        open={preparationOpen}
        percent={preparationPercent}
        reducedMotion={reducedMotion}
      />

    </div>
  );
}

export default AssistantChat;
