'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { concatChunks, downsampleTo16k, encodeWavPcm16 } from '@/lib/wav';
import { transcribeVoice, type VoiceApiError } from '@/lib/voiceApi';
import {
  createVoiceActivityDetector,
  type VoiceActivityDetector,
} from '@/lib/voiceActivity';

/**
 * Continuous, hands-free server voice mode.
 *
 * The microphone stays open while the conversation is active. A local VAD
 * marks the end of each utterance, the clip is transcribed by the free Vosk
 * backend, and the loop pauses while the assistant thinks/speaks before
 * resuming. There is no press-and-hold step: one tap starts the conversation,
 * one tap ends it.
 */

export type ServerVoiceStatus =
  | 'idle'
  | 'listening'
  | 'transcribing'
  | 'waiting'
  | 'error';

export interface ServerVoiceError {
  code: string;
  message: string;
}

export interface UseServerVoiceInputOptions {
  onTranscript: (text: string) => void;
  enabled?: boolean;
}

export interface UseServerVoiceInputReturn {
  supported: boolean;
  status: ServerVoiceStatus;
  error: ServerVoiceError | null;
  hint: string | null;
  /** Normalised microphone level (0..1) for the input meter. */
  level: number;
  start(): Promise<void>;
  stop(): Promise<void>;
  toggle(): void;
  /** Stop collecting while the assistant answers; `resume` re-arms the loop. */
  pause(): void;
  resume(): void;
}

const ERROR_MESSAGES = {
  'permission-denied':
    'دسترسی میکروفون رد شد. اجازه میکروفون را در تنظیمات مرورگر فعال کنید.',
  'mic-unavailable': 'میکروفون در دسترس نیست. اتصال آن را بررسی کنید.',
  'insecure-context':
    'برای مکالمه صوتی، صفحه باید با HTTPS یا localhost باز شود.',
  unsupported: 'این مرورگر امکان ضبط صدا را ندارد.',
  'stt-unavailable':
    'سرویس تشخیص صدا در دسترس نیست. اگر نسخهٔ آنلاین را باز کرده‌اید، سرویس تشخیص صدا باید روی همان سرور اجرا شود.',
  'stt-network':
    'اتصال به سرویس صدا برقرار نشد؛ اتصال اینترنت یا آدرس API را بررسی کنید.',
  'stt-timeout': 'سرویس صدا دیر پاسخ داد؛ دوباره تلاش کنید.',
  'stt-busy': 'تعداد درخواست‌های صوتی زیاد است؛ چند لحظه صبر کنید.',
  'stt-too-long': 'جمله خیلی طولانی شد؛ آن را کوتاه‌تر بگویید.',
  'stt-forbidden':
    'درخواست صوتی از این دامنه مجاز نیست. تنظیم دامنهٔ فرانت‌اند را بررسی کنید.',
  'stt-invalid': 'صدا به‌درستی ضبط نشد؛ دوباره صحبت کنید.',
  'stt-empty': 'صدایی شنیده نشد؛ دوباره صحبت کنید.',
} as const;

type ErrorCode = keyof typeof ERROR_MESSAGES;

const TOO_SHORT_HINT = 'جمله خیلی کوتاه بود؛ کامل‌تر بگویید.';

/** Backend accepts 60 s; leave headroom for resampling and the WAV header. */
const MAX_UTTERANCE_SECONDS = 55;
/** Clips below this are treated as a cough/click, never sent. */
const MIN_UTTERANCE_MS = 280;

interface RecordingSession {
  stream: MediaStream;
  context: AudioContext;
  source: MediaStreamAudioSourceNode;
  processor: ScriptProcessorNode;
  mute: GainNode;
  detector: VoiceActivityDetector;
  preRoll: Float32Array[];
  speechChunks: Float32Array[] | null;
  speechSamples: number;
  sampleRate: number;
  paused: boolean;
  transcribing: boolean;
}

type AudioContextCtor = typeof AudioContext;

/** ~250 ms of context before the detected onset, so the first syllable is kept. */
const PRE_ROLL_CHUNKS = 3;

function audioContextCtor(): AudioContextCtor | null {
  if (typeof window === 'undefined') return null;
  return (
    window.AudioContext ??
    (window as Window & { webkitAudioContext?: AudioContextCtor })
      .webkitAudioContext ??
    null
  );
}

function isSecure(): boolean {
  return typeof window === 'undefined' || window.isSecureContext !== false;
}

function mapCaptureError(error: unknown): ErrorCode {
  const name = (error as { name?: string } | null)?.name ?? '';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'permission-denied';
  }
  if (!isSecure()) return 'insecure-context';
  return 'mic-unavailable';
}

function mapApiError(error: unknown): ErrorCode {
  const failure = error as VoiceApiError | null;
  const code = failure?.code ?? '';
  const status = failure?.status;
  if (status === 403) return 'stt-forbidden';
  if (code === 'RATE_LIMITED' || status === 429) return 'stt-busy';
  if (status === 413) return 'stt-too-long';
  if (code === 'STT_NETWORK') return 'stt-network';
  if (code === 'STT_TIMEOUT') return 'stt-timeout';
  if (code === 'STT_EMPTY') return 'stt-empty';
  if (code === 'STT_INVALID_AUDIO') return 'stt-invalid';
  if (status !== undefined && status >= 500) return 'stt-unavailable';
  return 'stt-unavailable';
}

function rms(input: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < input.length; i += 1) sum += input[i]! * input[i]!;
  return Math.sqrt(sum / Math.max(1, input.length));
}

export function useServerVoiceInput({
  onTranscript,
  enabled = true,
}: UseServerVoiceInputOptions): UseServerVoiceInputReturn {
  const [supported, setSupported] = useState(false);
  const [status, setStatusState] = useState<ServerVoiceStatus>('idle');
  const [error, setError] = useState<ServerVoiceError | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const [level, setLevel] = useState(0);

  const statusRef = useRef<ServerVoiceStatus>('idle');
  const mountedRef = useRef(true);
  const sessionRef = useRef<RecordingSession | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const enabledRef = useRef(enabled);
  const lastLevelRef = useRef(0);
  /** Invalidates a `getUserMedia` that resolves after stop/unmount. */
  const startAttemptRef = useRef(0);
  const onTranscriptRef = useRef(onTranscript);
  const startRef = useRef<() => Promise<void>>(async () => {});
  const stopRef = useRef<() => Promise<void>>(async () => {});

  useEffect(() => {
    onTranscriptRef.current = onTranscript;
  }, [onTranscript]);

  useEffect(() => {
    const ok =
      enabled &&
      isSecure() &&
      typeof navigator !== 'undefined' &&
      Boolean(navigator.mediaDevices?.getUserMedia) &&
      audioContextCtor() !== null;
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) setSupported(ok);
    });
    return () => {
      cancelled = true;
    };
  }, [enabled]);

  const changeStatus = useCallback((next: ServerVoiceStatus) => {
    statusRef.current = next;
    setStatusState(next);
  }, []);

  /** Publish the meter at a human-visible rate, not once per audio block. */
  const publishLevel = useCallback((next: number) => {
    if (Math.abs(next - lastLevelRef.current) <= 0.01) return;
    lastLevelRef.current = next;
    setLevel(next);
  }, []);

  const resetLevel = useCallback(() => {
    lastLevelRef.current = 0;
    setLevel(0);
  }, []);

  const fail = useCallback(
    (code: ErrorCode) => {
      setError({ code, message: ERROR_MESSAGES[code] });
      resetLevel();
      changeStatus('error');
    },
    [changeStatus, resetLevel],
  );

  const cleanupSession = useCallback(async (session: RecordingSession) => {
    try {
      session.processor.onaudioprocess = null;
      session.processor.disconnect();
      session.source.disconnect();
      session.mute.disconnect();
    } catch {
      // nodes may already be disconnected
    }
    session.stream.getTracks().forEach((track) => {
      try {
        track.stop();
      } catch {
        // track may already be ended
      }
    });
    try {
      if (session.context.state !== 'closed') await session.context.close();
    } catch {
      // context may already be closed
    }
  }, []);

  const transcribeUtterance = useCallback(
    async (session: RecordingSession, chunks: Float32Array[]) => {
      if (sessionRef.current !== session) return;
      session.speechChunks = null;
      session.speechSamples = 0;
      session.transcribing = true;
      session.detector.reset();
      resetLevel();
      changeStatus('transcribing');

      const samples = concatChunks(chunks);
      const durationMs = (samples.length / session.sampleRate) * 1000;
      if (samples.length === 0 || durationMs < MIN_UTTERANCE_MS) {
        session.transcribing = false;
        session.paused = false;
        session.detector.reset();
        setHint(TOO_SHORT_HINT);
        changeStatus('listening');
        return;
      }

      const controller = new AbortController();
      abortRef.current = controller;
      try {
        const pcm16 = downsampleTo16k(samples, session.sampleRate);
        const wav = encodeWavPcm16(pcm16);
        const text = await transcribeVoice(wav, controller.signal);
        if (!mountedRef.current || sessionRef.current !== session) return;
        setError(null);
        setHint(null);
        session.transcribing = false;
        // Keep the microphone open but ignore audio until the assistant's
        // answer has been delivered; the UI resumes the loop afterwards.
        session.paused = true;
        changeStatus('waiting');
        onTranscriptRef.current(text);
      } catch (transcriptionError) {
        if (
          controller.signal.aborted ||
          !mountedRef.current ||
          sessionRef.current !== session
        ) {
          return;
        }
        // A failed transcription must not kill the conversation. Report the
        // problem and keep listening so the user can simply speak again.
        const code = mapApiError(transcriptionError);
        session.transcribing = false;
        session.paused = false;
        session.detector.reset();
        setError({ code, message: ERROR_MESSAGES[code] });
        changeStatus('listening');
      } finally {
        if (abortRef.current === controller) abortRef.current = null;
      }
    },
    [changeStatus, resetLevel],
  );

  const start = useCallback(async () => {
    if (!supported) {
      fail('unsupported');
      return;
    }
    if (sessionRef.current) return;
    const Ctor = audioContextCtor();
    if (!Ctor || !navigator.mediaDevices?.getUserMedia) {
      fail('unsupported');
      return;
    }

    const attempt = startAttemptRef.current + 1;
    startAttemptRef.current = attempt;
    setError(null);
    setHint(null);
    resetLevel();
    let context: AudioContext | null = null;
    let stream: MediaStream | null = null;
    try {
      context = new Ctor();
      void context.resume().catch(() => {});
      const audioConstraints = {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      } as const;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: audioConstraints,
        });
      } catch (constraintError) {
        const name = (constraintError as { name?: string } | null)?.name ?? '';
        // Safari and some embedded browsers reject advanced constraints;
        // retrying with plain audio keeps the server path usable there.
        if (name === 'NotAllowedError' || name === 'SecurityError') {
          throw constraintError;
        }
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      }
      if (!mountedRef.current || startAttemptRef.current !== attempt) {
        stream.getTracks().forEach((track) => track.stop());
        await context.close();
        return;
      }
      if (context.state === 'suspended') await context.resume();

      const source = context.createMediaStreamSource(stream);
      const processor = context.createScriptProcessor(4096, 1, 1);
      const mute = context.createGain();
      mute.gain.value = 0;
      source.connect(processor);
      processor.connect(mute);
      mute.connect(context.destination);

      const detector = createVoiceActivityDetector({
        speechThreshold: 0.05,
        onsetMs: 80,
        silenceMs: 800,
        minSpeechMs: 280,
      });

      const session: RecordingSession = {
        stream,
        context,
        source,
        processor,
        mute,
        detector,
        preRoll: [],
        speechChunks: null,
        speechSamples: 0,
        sampleRate: context.sampleRate,
        paused: false,
        transcribing: false,
      };
      sessionRef.current = session;

      processor.onaudioprocess = (event) => {
        if (sessionRef.current !== session) return;
        // While paused there is nothing to meter or capture; staying idle here
        // also avoids render churn during the assistant's answer.
        if (session.paused || session.transcribing) return;
        const input = event.inputBuffer.getChannelData(0);
        const raw = rms(input);
        const copy = new Float32Array(input);
        publishLevel(Math.min(1, raw * 6));

        // Same normalisation as the browser-voice VAD (0..1).
        const boundary = session.detector.update(
          Math.min(1, raw * 2),
          performance.now(),
        );

        if (boundary?.type === 'speech_start') {
          session.speechChunks = [...session.preRoll, copy];
          session.speechSamples = session.speechChunks.reduce(
            (sum, chunk) => sum + chunk.length,
            0,
          );
          session.preRoll = [];
          setHint(null);
          return;
        }

        if (session.speechChunks) {
          session.speechChunks.push(copy);
          session.speechSamples += copy.length;
        } else {
          session.preRoll.push(copy);
          if (session.preRoll.length > PRE_ROLL_CHUNKS) session.preRoll.shift();
        }

        if (boundary?.type === 'speech_end' && session.speechChunks) {
          if (!boundary.accepted) {
            session.speechChunks = null;
            session.speechSamples = 0;
            if (boundary.durationMs >= 80) setHint(TOO_SHORT_HINT);
            return;
          }
          const chunks = session.speechChunks;
          void transcribeUtterance(session, chunks);
          return;
        }

        // Never silently drop the tail of a very long utterance: submit what
        // was captured instead of exceeding the backend limit.
        if (
          session.speechChunks &&
          session.speechSamples >= session.sampleRate * MAX_UTTERANCE_SECONDS
        ) {
          const chunks = session.speechChunks;
          void transcribeUtterance(session, chunks);
        }
      };

      changeStatus('listening');
    } catch (captureError) {
      if (context) {
        try {
          if (context.state !== 'closed') await context.close();
        } catch {
          // ignore
        }
      }
      stream?.getTracks().forEach((track) => track.stop());
      if (mountedRef.current) fail(mapCaptureError(captureError));
    }
  }, [changeStatus, fail, publishLevel, resetLevel, supported, transcribeUtterance]);

  const stop = useCallback(async () => {
    startAttemptRef.current += 1;
    const session = sessionRef.current;
    sessionRef.current = null;
    abortRef.current?.abort();
    abortRef.current = null;
    resetLevel();
    setHint(null);
    setError(null);
    if (session) await cleanupSession(session);
    changeStatus('idle');
  }, [changeStatus, cleanupSession, resetLevel]);

  const pause = useCallback(() => {
    const session = sessionRef.current;
    if (!session) return;
    session.paused = true;
    session.speechChunks = null;
    session.speechSamples = 0;
    session.preRoll = [];
    session.detector.reset();
    resetLevel();
    if (statusRef.current === 'listening') changeStatus('waiting');
  }, [changeStatus, resetLevel]);

  const resume = useCallback(() => {
    const session = sessionRef.current;
    if (!session || session.transcribing) return;
    session.paused = false;
    session.speechChunks = null;
    session.speechSamples = 0;
    session.preRoll = [];
    session.detector.reset();
    resetLevel();
    setError(null);
    setHint(null);
    changeStatus('listening');
  }, [changeStatus, resetLevel]);

  const toggle = useCallback(() => {
    const current = statusRef.current;
    if (current === 'idle' || current === 'error') {
      void (async () => {
        // Defensive: an error may have left a capture session behind.
        if (sessionRef.current) await stopRef.current();
        await startRef.current();
      })();
      return;
    }
    void stopRef.current();
  }, []);

  useEffect(() => {
    startRef.current = start;
  }, [start]);
  useEffect(() => {
    stopRef.current = stop;
  }, [stop]);

  // If the fallback stops being the right input channel (for example the
  // browser recogniser recovered), never leave a microphone session behind.
  useEffect(() => {
    const previous = enabledRef.current;
    enabledRef.current = enabled;
    if (previous && !enabled) void stopRef.current();
  }, [enabled]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      startAttemptRef.current += 1;
      abortRef.current?.abort();
      abortRef.current = null;
      const session = sessionRef.current;
      sessionRef.current = null;
      if (session) void cleanupSession(session);
    };
  }, [cleanupSession]);

  return {
    supported,
    status,
    error,
    hint,
    level,
    start,
    stop,
    toggle,
    pause,
    resume,
  };
}
