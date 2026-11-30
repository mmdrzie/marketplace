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

  useEffect(() => {
    onTranscriptRef.current = onTranscript;
    onUserSpeechRef.current = onUserSpeech;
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
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    recognition.onresult = (event) => {
      let finalText = '';
      for (let i = 0; i < event.results.length; i += 1) {
        const result = event.results[i];
        if (result.isFinal) finalText += result[0]?.transcript ?? '';
      }
      if (!finalText.trim()) {
        changeStatus('transcribing');
        return;
      }
      changeStatus('transcribing');
      cleanupMic();
      onTranscriptRef.current(finalText.trim());
      recognitionRef.current = null;
      changeStatus('idle');
    };
    recognition.onerror = (event) => {
      stopRecognition();
      cleanupMic();
      changeStatus(mapRecognitionError(event.error));
    };
    recognition.onend = () => {
      recognitionRef.current = null;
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

  const stop = useCallback(() => {
    if (!supportedRef.current) return;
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
      stopRecognition();

      const utterance = new UtteranceCtor(text);
      utterance.lang = 'fa-IR';
      utterance.onboundary = () => setLevel(0.14);
      utterance.onend = () => {
        speakingRef.current = false;
        stopLevelLoop();
        cleanupMic();
        changeStatus('idle');
      };
      utterance.onerror = () => {
        speakingRef.current = false;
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
