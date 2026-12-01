'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { readAiSseStream } from '@/lib/aiSse';
import type {
  AiChatMessage,
  AiEvent,
  AiFilter,
  AiResultItem,
  AiSourceState,
  AiStatus,
} from '@/types/ai';

/**
 * Conversation persistence key (sessionStorage, JSON array of AiChatMessage).
 * Stored as JSON; a newline-delimited `role: text` transcript is also accepted
 * on read for backward compatibility with older sessions.
 */
export const AI_CONVERSATION_STORAGE_KEY = 'td-ai-assistant:conversation';

function isChatMessage(value: unknown): value is AiChatMessage {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const obj = value as Record<string, unknown>;
  return (
    (obj.role === 'user' || obj.role === 'assistant') && typeof obj.content === 'string'
  );
}

function parseTranscript(text: string): AiChatMessage[] {
  return text
    .split(/\r?\n/)
    .map((line) => {
      const match = /^(user|assistant|you|bot)\s*:\s*(.*)$/i.exec(line.trim());
      if (!match) return { role: 'user' as const, content: line.trim() };
      const role: AiChatMessage['role'] = /^(assistant|bot)$/i.test(match[1])
        ? 'assistant'
        : 'user';
      return { role, content: match[2] };
    })
    .filter((message) => message.content.length > 0);
}

function readStoredConversation(storageKey: string): AiChatMessage[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.sessionStorage.getItem(storageKey);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed.filter(isChatMessage).map((m) => ({ ...m }));
    if (typeof parsed === 'string') return parseTranscript(parsed);
  } catch {
    // corrupted or unavailable storage — start a fresh conversation
  }
  return [];
}

function persistConversation(storageKey: string, messages: AiChatMessage[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(storageKey, JSON.stringify(messages));
  } catch {
    // storage full or disabled — the in-memory conversation still works
  }
}

function upsertSource(prev: AiSourceState[], next: AiSourceState): AiSourceState[] {
  const index = prev.findIndex((item) => item.source === next.source);
  if (index === -1) return [...prev, next];
  const copy = prev.slice();
  copy[index] = next;
  return copy;
}

function streamError(err: unknown): { code: string; fallback?: string } {
  const obj = err as { aiCode?: string; aiFallback?: string; code?: string } | null;
  const code = obj?.aiCode ?? obj?.code ?? 'NETWORK_ERROR';
  const fallback = obj?.aiFallback;
  return { code, ...(fallback !== undefined ? { fallback } : {}) };
}

export interface UseAssistantStreamOptions {
  /** Per-conversation key in sessionStorage. Defaults to the legacy single chat. */
  storageKey?: string;
}

export interface UseAssistantStreamReturn {
  /** Committed chat turns (the in-flight assistant answer is in `assistantText`). */
  messages: AiChatMessage[];
  /** Accumulated text of the assistant answer currently being streamed. */
  assistantText: string;
  status: AiStatus;
  filters: AiFilter[];
  sources: AiSourceState[];
  results: AiResultItem[];
  error: { code: string; fallback?: string } | null;
  send(text: string, city?: string): Promise<void>;
  stop(): void;
  /** Clear in-memory state without deleting the stored conversation. */
  clear(): void;
  /** Clear in-memory state and delete this conversation's stored transcript. */
  reset(): void;
  /** Let the voice layer drive listening/transcribing/speaking states. */
  setStatus(status: AiStatus): void;
}

/**
 * Client hook driving POST /api/v1/ai/assistant and its SSE response.
 * Results are only ever taken from `results` events — nothing is synthesised.
 */
export function useAssistantStream(options: UseAssistantStreamOptions = {}): UseAssistantStreamReturn {
  const storageKey = options.storageKey ?? AI_CONVERSATION_STORAGE_KEY;
  const [messages, setMessages] = useState<AiChatMessage[]>([]);
  const [assistantText, setAssistantText] = useState('');
  const [status, setStatusState] = useState<AiStatus>('idle');
  const [filters, setFilters] = useState<AiFilter[]>([]);
  const [sources, setSources] = useState<AiSourceState[]>([]);
  const [results, setResults] = useState<AiResultItem[]>([]);
  const [error, setError] = useState<{ code: string; fallback?: string } | null>(null);

  const messagesRef = useRef<AiChatMessage[]>([]);
  const textRef = useRef('');
  const abortRef = useRef<AbortController | null>(null);
  const generationRef = useRef(0);
  const finalizedRef = useRef(true);
  const terminalRef = useRef<AiStatus | null>(null);

  const commitMessages = useCallback((next: AiChatMessage[]) => {
    messagesRef.current = next;
    setMessages(next);
  }, []);

  const commitText = useCallback((next: string) => {
    textRef.current = next;
    setAssistantText(next);
  }, []);

  // Hydrate after mount / conversation switch to avoid an SSR markup mismatch.
  useEffect(() => {
    let cancelled = false;
    const stored = readStoredConversation(storageKey);
    queueMicrotask(() => {
      if (!cancelled) commitMessages(stored);
    });
    return () => {
      cancelled = true;
    };
  }, [storageKey, commitMessages]);

  useEffect(
    () => () => {
      abortRef.current?.abort();
      abortRef.current = null;
    },
    [],
  );

  /** Commit the assistant answer once and move to a terminal state. */
  const finalize = useCallback(
    (finalStatus: AiStatus) => {
      if (!finalizedRef.current) {
        finalizedRef.current = true;
        const text = textRef.current;
        if (text) {
          const next = [...messagesRef.current, { role: 'assistant' as const, content: text }];
          commitMessages(next);
          persistConversation(storageKey, next);
        }
      }
      if (terminalRef.current === null) {
        terminalRef.current = finalStatus;
        setStatusState(finalStatus);
      }
    },
    [commitMessages, storageKey],
  );

  const applyEvent = useCallback(
    (event: AiEvent) => {
      // Once a terminal event arrived, only a later error may still surface.
      if (terminalRef.current !== null && event.type !== 'error') return;
      switch (event.type) {
        case 'intent':
          setFilters(event.filters);
          setStatusState((current) => (terminalRef.current === null ? 'searching' : current));
          break;
        case 'source_start':
          setSources((prev) => upsertSource(prev, { source: event.source, state: 'running', count: 0 }));
          setStatusState((current) =>
            terminalRef.current === null ? 'searching' : current,
          );
          break;
        case 'source_done':
          setSources((prev) =>
            upsertSource(prev, { source: event.source, state: 'done', count: event.count }),
          );
          break;
        case 'token':
          commitText(textRef.current + event.text);
          setStatusState((current) => (terminalRef.current === null ? 'streaming' : current));
          break;
        case 'results':
          setResults(event.items);
          break;
        case 'done':
          finalize('done');
          break;
        case 'error':
          setError({
            code: event.code,
            ...(event.fallback !== undefined ? { fallback: event.fallback } : {}),
          });
          finalize('error');
          break;
      }
    },
    [commitText, finalize],
  );

  const send = useCallback(
    async (text: string, city?: string) => {
      const content = text.trim();
      if (!content) return;

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      const generation = ++generationRef.current;
      finalizedRef.current = false;
      terminalRef.current = null;

      const stored = readStoredConversation(storageKey);
      const history = stored.length > 0 ? stored : messagesRef.current;
      const outgoing: AiChatMessage[] = [...history, { role: 'user' as const, content }];
      commitMessages(outgoing);
      persistConversation(storageKey, outgoing);

      commitText('');
      setFilters([]);
      setSources([]);
      setResults([]);
      setError(null);
      setStatusState('thinking');

      try {
        const base = process.env.NEXT_PUBLIC_API_URL || '';
        const response = await fetch(`${base}/api/v1/ai/assistant`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
          credentials: 'include',
          body: JSON.stringify({
            messages: outgoing.slice(-10),
            ...(city ? { context: { city } } : {}),
          }),
          signal: controller.signal,
        });

        if (!response.ok) {
          let code = `HTTP_${response.status}`;
          let fallback: string | undefined;
          try {
            const data: unknown = await response.json();
            if (data && typeof data === 'object') {
              const obj = data as {
                code?: string;
                fallback?: string;
                error?: { code?: string; fallback?: string };
              };
              code = obj.error?.code ?? obj.code ?? code;
              fallback = obj.error?.fallback ?? obj.fallback;
            }
          } catch {
            // non-JSON error response — keep the HTTP status code
          }
          throw Object.assign(new Error(code), { aiCode: code, aiFallback: fallback });
        }

        if (!response.body) {
          throw Object.assign(new Error('NO_STREAM'), { aiCode: 'NO_STREAM' });
        }

        await readAiSseStream(
          response.body,
          (event) => {
            if (generation === generationRef.current && !controller.signal.aborted) {
              applyEvent(event);
            }
          },
          controller.signal,
        );
        if (generation === generationRef.current && !controller.signal.aborted) {
          finalize('done');
        }
      } catch (err) {
        if (generation !== generationRef.current || controller.signal.aborted) return;
        setError(streamError(err));
        finalize('error');
      } finally {
        if (abortRef.current === controller) abortRef.current = null;
      }
    },
    [applyEvent, commitMessages, commitText, finalize, storageKey],
  );

  const stop = useCallback(() => {
    const controller = abortRef.current;
    if (controller) {
      abortRef.current = null;
      controller.abort();
    }
    generationRef.current++;
    if (terminalRef.current === null) finalize('idle');
  }, [finalize]);

  const clear = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    generationRef.current++;
    finalizedRef.current = true;
    terminalRef.current = null;
    commitMessages([]);
    commitText('');
    setFilters([]);
    setSources([]);
    setResults([]);
    setError(null);
    setStatusState('idle');
  }, [commitMessages, commitText]);

  const reset = useCallback(() => {
    clear();
    if (typeof window !== 'undefined') {
      try {
        window.sessionStorage.removeItem(storageKey);
      } catch {
        // ignore unavailable storage
      }
    }
  }, [clear, storageKey]);

  const setStatus = useCallback((next: AiStatus) => {
    setStatusState(next);
  }, []);

  return {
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
    reset,
    setStatus,
  };
}
