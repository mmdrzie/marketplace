'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { AiVoiceStatus } from '@/types/ai';

/**
 * Minimal typings for the Web Speech recognition API: TypeScript's DOM lib only
 * declares SpeechRecognitionResult/Alternative, not the recogniser itself.
 */
interface VoiceRecognitionAlternative {
  transcript: string;
}

interface VoiceRecognitionResult {
  isFinal: boolean;
  [index: number]: VoiceRecognitionAlternative;
}

interface VoiceRecognitionEvent {
  resultIndex: number;
  results: ArrayLike<VoiceRecognitionResult>;
}

interface VoiceRecognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: VoiceRecognitionEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  onspeechstart: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type VoiceRecognitionCtor = new () => VoiceRecognition;

type VoiceWindow = Window & {
  SpeechRecognition?: VoiceRecognitionCtor;
  webkitSpeechRecognition?: VoiceRecognitionCtor;
  AudioContext?: typeof globalThis.AudioContext;
  webkitAudioContext?: typeof globalThis.AudioContext;
  SpeechSynthesisUtterance?: typeof globalThis.SpeechSynthesisUtterance;
};

function voiceWindow(): VoiceWindow | null {
  return typeof window === 'undefined' ? null : (window as VoiceWindow);
}

function getRecognitionCtor(): VoiceRecognitionCtor | null {
  const w = voiceWindow();
  if (!w) return null;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

function getUtteranceCtor(): typeof globalThis.SpeechSynthesisUtterance | null {
  const w = voiceWindow();
  if (!w) return null;
  return w.SpeechSynthesisUtterance ?? null;
}

function getSynthesis(): SpeechSynthesis | null {
  return voiceWindow()?.speechSynthesis ?? null;
}

function mapRecognitionError(code: string): AiVoiceStatus {
  if (
    code === 'not-allowed' ||
    code === 'service-not-allowed' ||
    code === 'language-not-supported'
  ) {
    return 'unsupported';
  }
  return 'error';
}

/** Mic RMS above this level while speaking is treated as barge-in. */
const BARGE_IN_THRESHOLD = 0.12;

export interface UseVoiceSessionOptions {
  onTranscript: (text: string) => void;
  onUserSpeech?: () => void;
  /** Keep recognition and the mic open between utterances (live call mode). */
  continuous?: boolean;
}

export interface UseVoiceSessionReturn {
  status: AiVoiceStatus;
  /** Normalised microphone level (0..1), also pulsed on speech boundaries. */
  level: number;
  supported: boolean;
  /** Start recognition + mic level monitoring. No-op when unsupported. */
  start(): Promise<void>;
  /** Stop recognition and release the microphone. */
  stop(): void;
  /** Speak text with fa-IR synthesis. */
  speak(text: string): void;
  /** Cancel synthesis; sets `interrupted` when speech was active. */
  cancelSpeech(): void;
  /** Stop while listening, barge in while speaking, otherwise start. */
  toggle(): void;
}

/**
 * Real-browser voice session: fa-IR speech recognition, fa-IR synthesis and an
 * AnalyserNode-driven level meter. Every action is a no-op when unsupported.
 */
export function useVoiceSession({
  onTranscript,
  onUserSpeech,
  continuous = false,
}: UseVoiceSessionOptions): UseVoiceSessionReturn {
  const [status, setStatusState] = useState<AiVoiceStatus>('unsupported');
  const [level, setLevel] = useState(0);
  const [supported, setSupported] = useState(false);

  const statusRef = useRef<AiVoiceStatus>('unsupported');
  const supportedRef = useRef(false);
  const recognitionRef = useRef<VoiceRecognition | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const contextRef = useRef<AudioContext | null>(null);
  const sourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const samplesRef = useRef<Uint8Array<ArrayBuffer> | null>(null);
  const rafRef = useRef<number | null>(null);
  const speakingRef = useRef(false);

  const onTranscriptRef = useRef(onTranscript);
  const onUserSpeechRef = useRef(onUserSpeech);
  const continuousRef = useRef(continuous);
  const manualStopRef = useRef(false);
  const startRef = useRef<() => Promise<void>>(() => Promise.resolve());

  useEffect(() => {
    onTranscriptRef.current = onTranscript;
    onUserSpeechRef.current = onUserSpeech;
    continuousRef.current = continuous;
  });

  useEffect(() => {
    const ok = getRecognitionCtor() !== null;
    supportedRef.current = ok;
    let cancelled = false;
    // Defer rendering updates until after hydration to avoid a mismatch.
    queueMicrotask(() => {
      if (cancelled) return;
      setSupported(ok);
      if (ok) {
        statusRef.current = 'idle';
        setStatusState('idle');
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const changeStatus = useCallback((next: AiVoiceStatus) => {
    statusRef.current = next;
    setStatusState(next);
  }, []);

  const stopLevelLoop = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const cleanupMic = useCallback(() => {
    stopLevelLoop();
    sourceRef.current?.disconnect();
    sourceRef.current = null;
    analyserRef.current = null;
    samplesRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    const context = contextRef.current;
    contextRef.current = null;
    if (context) {
      try {
        void context.close();
      } catch {
        // context may already be closed
      }
    }
    setLevel(0);
  }, [stopLevelLoop]);

  const stopRecognition = useCallback(() => {
    const recognition = recognitionRef.current;
    recognitionRef.current = null;
    if (recognition) {
      recognition.onresult = null;
      recognition.onerror = null;
      recognition.onend = null;
      recognition.onspeechstart = null;
      try {
        recognition.stop();
      } catch {
        // recogniser may have already ended
      }
    }
  }, []);

  const cancelSpeech = useCallback(() => {
    stopLevelLoop();
    const wasSpeaking = speakingRef.current || statusRef.current === 'speaking';
    speakingRef.current = false;
    try {
      getSynthesis()?.cancel();
    } catch {
      // synthesis may be unavailable
    }
    if (wasSpeaking) changeStatus('interrupted');
  }, [changeStatus, stopLevelLoop]);

  const handleBargeIn = useCallback(() => {
    if (!speakingRef.current) return;
    onUserSpeechRef.current?.();
    cancelSpeech();
  }, [cancelSpeech]);

  const startLevelLoop = useCallback(
    (mode: 'listening' | 'speaking') => {
      stopLevelLoop();
      const tick = () => {
        const analyser = analyserRef.current;
        if (!analyser) return;
        const samples = samplesRef.current ?? new Uint8Array(analyser.fftSize);
        samplesRef.current = samples;
        analyser.getByteTimeDomainData(samples);
        let sum = 0;
        for (let i = 0; i < samples.length; i += 1) {
          const sample = (samples[i] - 128) / 128;
          sum += sample * sample;
        }
        const rms = samples.length > 0 ? Math.sqrt(sum / samples.length) : 0;
        const normalized = Math.min(1, rms * 2);
        setLevel(normalized);
        if (mode === 'speaking' && normalized > BARGE_IN_THRESHOLD) {
          handleBargeIn();
          return;
        }
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    },
    [handleBargeIn, stopLevelLoop],
  );

  const ensureMic = useCallback(async (): Promise<boolean> => {
    if (analyserRef.current) return true;
    const w = voiceWindow();
    const audioCtor = w?.AudioContext ?? w?.webkitAudioContext;
    if (!w || !navigator.mediaDevices?.getUserMedia || !audioCtor) return false;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const context = new audioCtor();
      contextRef.current = context;
      const source = context.createMediaStreamSource(stream);
      sourceRef.current = source;
      const analyser = context.createAnalyser();
      analyser.fftSize = 1024;
      source.connect(analyser);
      analyserRef.current = analyser;
      samplesRef.current = new Uint8Array(analyser.fftSize);
      if (context.state === 'suspended') await context.resume();
      return true;
    } catch {
      cleanupMic();
      return false;
    }
  }, [cleanupMic]);

  const createRecognition = useCallback((): VoiceRecognition | null => {
    const Ctor = getRecognitionCtor();
    if (!Ctor) return null;
    const recognition = new Ctor();
    recognition.lang = 'fa-IR';
    recognition.continuous = continuousRef.current;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    recognition.onresult = (event) => {
      let finalText = '';
      const from = continuousRef.current ? (event.resultIndex ?? 0) : 0;
      for (let i = from; i < event.results.length; i += 1) {
        const result = event.results[i];
        if (result.isFinal) finalText += result[0]?.transcript ?? '';
      }
      if (!finalText.trim()) {
        changeStatus('transcribing');
        return;
      }
      changeStatus('transcribing');
      onTranscriptRef.current(finalText.trim());
      if (continuousRef.current) {
        // Keep the mic and the analyser alive — the call stays open.
        changeStatus('listening');
      } else {
        cleanupMic();
        recognitionRef.current = null;
        changeStatus('idle');
      }
    };
    recognition.onerror = (event) => {
      stopRecognition();
      if (continuousRef.current && !manualStopRef.current) {
        // `start()` refuses to run while status is 'listening', so drop back to
        // idle first — otherwise the restart is silently skipped and the mic
        // never hears anything again.
        changeStatus('idle');
        void startRef.current?.();
        return;
      }
      cleanupMic();
      changeStatus(mapRecognitionError(event.error));
    };
    recognition.onend = () => {
      recognitionRef.current = null;
      if (continuousRef.current && !manualStopRef.current) {
        // Recognition may end on silence; reopen it without releasing the mic.
        // The idle status is required for start() to accept the restart.
        changeStatus('idle');
        void startRef.current?.();
        return;
      }
      if (statusRef.current === 'listening' || statusRef.current === 'transcribing') {
        changeStatus('idle');
      }
    };
    recognition.onspeechstart = () => {
      // Keep level monitoring driven by the analyser; status stays listening.
    };

    recognitionRef.current = recognition;
    return recognition;
  }, [changeStatus, cleanupMic, stopRecognition]);

  const start = useCallback(async () => {
    if (!supportedRef.current) return;
    manualStopRef.current = false;
    if (statusRef.current === 'listening' || statusRef.current === 'transcribing') return;
    if (statusRef.current === 'speaking') {
      onUserSpeechRef.current?.();
      cancelSpeech();
    }
    stopRecognition();
    changeStatus('listening');

    const recognition = createRecognition();
    if (!recognition) {
      changeStatus('unsupported');
      return;
    }
    try {
      recognition.start();
    } catch {
      changeStatus('error');
      return;
    }
    if (await ensureMic()) {
      startLevelLoop('listening');
    } else {
      stopRecognition();
      changeStatus('error');
    }
  }, [cancelSpeech, changeStatus, createRecognition, ensureMic, startLevelLoop, stopRecognition]);

  useEffect(() => {
    startRef.current = () => start();
  }, [start]);

  const stop = useCallback(() => {
    if (!supportedRef.current) return;
    manualStopRef.current = true;
    stopRecognition();
    cleanupMic();
    speakingRef.current = false;
    try {
      getSynthesis()?.cancel();
    } catch {
      // ignore
    }
    if (statusRef.current !== 'unsupported') changeStatus('idle');
  }, [changeStatus, cleanupMic, stopRecognition]);

  const speak = useCallback(
    (text: string) => {
      if (!supportedRef.current || !text.trim()) return;
      const UtteranceCtor = getUtteranceCtor();
      const synthesis = getSynthesis();
      if (!UtteranceCtor || !synthesis) {
        changeStatus('unsupported');
        return;
      }
      cancelSpeech();
      if (!continuousRef.current) stopRecognition();

      // Some browsers never fire `onend` for speech synthesis. In a live call
      // that would leave the session stuck in `speaking` with a dead mic, so a
      // watchdog reopens the call after an estimated speaking duration.
      let watchdog: number | null = null;
      const clearWatchdog = () => {
        if (watchdog !== null) {
          window.clearTimeout(watchdog);
          watchdog = null;
        }
      };

      const utterance = new UtteranceCtor(text);
      utterance.lang = 'fa-IR';
      utterance.onboundary = () => setLevel(0.14);
      utterance.onend = () => {
        clearWatchdog();
        speakingRef.current = false;
        if (continuousRef.current && !manualStopRef.current) {
          // Recognition may have ended while the answer was spoken; force an
          // idle state so start() actually reopens the microphone.
          changeStatus('idle');
          void startRef.current?.();
          return;
        }
        stopLevelLoop();
        cleanupMic();
        changeStatus('idle');
      };
      utterance.onerror = () => {
        clearWatchdog();
        speakingRef.current = false;
        if (continuousRef.current && !manualStopRef.current) {
          changeStatus('idle');
          void startRef.current?.();
          return;
        }
        stopLevelLoop();
        cleanupMic();
        changeStatus('error');
      };

      speakingRef.current = true;
      changeStatus('speaking');
      try {
        synthesis.speak(utterance);
      } catch {
        speakingRef.current = false;
        changeStatus('error');
        return;
      }
      if (continuousRef.current) {
        const duration = Math.min(14000, Math.max(3000, text.length * 120));
        watchdog = window.setTimeout(() => {
          if (
            continuousRef.current &&
            !manualStopRef.current &&
            statusRef.current === 'speaking'
          ) {
            speakingRef.current = false;
            try {
              getSynthesis()?.cancel();
            } catch {
              // ignore
            }
            changeStatus('idle');
            void startRef.current?.();
          }
        }, duration);
      }
      void ensureMic().then((ok) => {
        if (ok && speakingRef.current) startLevelLoop('speaking');
      });
    },
    [cancelSpeech, changeStatus, cleanupMic, ensureMic, startLevelLoop, stopRecognition, stopLevelLoop],
  );

  const toggle = useCallback(() => {
    if (statusRef.current === 'listening' || statusRef.current === 'transcribing') {
      stop();
    } else if (statusRef.current === 'speaking') {
      onUserSpeechRef.current?.();
      cancelSpeech();
      void start();
    } else {
      void start();
    }
  }, [cancelSpeech, start, stop]);

  useEffect(
    () => () => {
      const recognition = recognitionRef.current;
      recognitionRef.current = null;
      if (recognition) {
        recognition.onresult = null;
        recognition.onerror = null;
        recognition.onend = null;
        recognition.onspeechstart = null;
        try {
          recognition.abort();
        } catch {
          // recogniser may already be idle
        }
      }
      stopLevelLoop();
      speakingRef.current = false;
      try {
        getSynthesis()?.cancel();
      } catch {
        // ignore
      }
      cleanupMic();
    },
    [cleanupMic, stopLevelLoop],
  );

  return {
    status,
    level,
    supported,
    start,
    stop,
    speak,
    cancelSpeech,
    toggle,
  };
}
