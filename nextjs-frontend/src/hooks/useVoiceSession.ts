'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { AiVoiceStatus } from '@/types/ai';
import {
  getCillaEngine,
  type CillaLoadProgress,
  type CillaStatus,
  type CillaTtsEngine,
} from '@/lib/cillaTts';
import { hasWordEvidence, isEchoLike, isExactEcho } from '@/lib/bargeIn';
import {
  adaptiveSilenceMs,
  endpointDelayMs,
  endpointHint,
  isBackchannel,
  isStopWord,
  toSpokenAnswer,
} from '@/lib/conversationPolicy';
import {
  createEndpointArbiter,
  ENDPOINT_PRIORITY,
  type EndpointArbiter,
  type EndpointRequest,
} from '@/lib/voiceEndpoint';
import {
  appendResult,
  joinTranscript,
  normalizeTranscript,
  VoiceTurn,
} from '@/lib/voiceTurn';
import { formatSpeechText } from '@/lib/speakFormatter';
import { getCillaTuning } from '@/lib/cillaTuning';
import {
  callStateForVoiceStatus,
  canTransition,
  type VoiceCallState,
} from '@/lib/voiceCallState';
import {
  createVoiceActivityDetector,
  DEFAULT_VOICE_ACTIVITY,
  type VoiceActivityConfig,
} from '@/lib/voiceActivity';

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
  onstart: (() => void) | null;
  onaudiostart: (() => void) | null;
  onresult: ((event: VoiceRecognitionEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  onspeechstart: (() => void) | null;
  onspeechend: (() => void) | null;
  onaudioend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

export type VoiceRecognitionErrorCode =
  | 'permission-denied'
  | 'service-unavailable'
  | 'language-unsupported'
  | 'no-speech'
  | 'network'
  | 'recognition-ended'
  | 'start-failed'
  | 'mic-unavailable'
  | 'insecure-context';

export interface VoiceRecognitionError {
  code: VoiceRecognitionErrorCode;
  message: string;
}

const VOICE_ERROR_MESSAGES: Record<VoiceRecognitionErrorCode, string> = {
  'permission-denied':
    'دسترسی میکروفون رد شد. اجازه میکروفون را در تنظیمات مرورگر فعال کنید.',
  'service-unavailable': 'سرویس تشخیص گفتار این مرورگر در دسترس نیست.',
  'language-unsupported': 'تشخیص گفتار فارسی در این مرورگر یا دستگاه پشتیبانی نمی‌شود.',
  'no-speech': 'صدایی شنیده نشد؛ دوباره صحبت کنید.',
  network: 'خطای شبکه در تشخیص گفتار. اتصال اینترنت را بررسی کنید.',
  'recognition-ended': 'تشخیص گفتار غیرمنتظره پایان یافت. دوباره تلاش کنید.',
  'start-failed': 'شروع تشخیص گفتار ناموفق بود. دوباره تلاش کنید.',
  'mic-unavailable': 'میکروفون در دسترس نیست. اتصال آن را بررسی کنید.',
  'insecure-context':
    'میکروفون و تشخیص گفتار فقط روی HTTPS یا localhost کار می‌کنند.',
};

/**
 * Android Chromium's recogniser opens its own microphone. Holding a second
 * `getUserMedia` stream for the level meter competes with it and is a known
 * cause of silent recognition sessions, so the recogniser owns the mic there.
 */
export function shouldDeferMicCapture(
  userAgent = typeof navigator === 'undefined' ? '' : navigator.userAgent,
): boolean {
  if (!userAgent) return false;
  return (
    /Android/i.test(userAgent) &&
    /Chrome\/|Chromium\/|CriOS\/|SamsungBrowser\//i.test(userAgent) &&
    !/Firefox\/|FxiOS\//i.test(userAgent)
  );
}

function voiceDiagnostic(
  event: string,
  detail?: Record<string, string | number | boolean>,
): void {
  if (process.env.NODE_ENV !== 'development') return;
  if (typeof console === 'undefined' || typeof console.debug !== 'function') return;
  // Never include transcript text, audio data or credentials here.
  console.debug('[voice-stt]', event, detail ?? '');
}

/**
 * Development-only turn trace. Logs counts, ids and timestamps — never raw
 * transcript text or audio. This is intentionally cheap in production.
 */
function voiceTrace(
  event: string,
  detail?: Record<string, string | number | boolean>,
): void {
  if (process.env.NODE_ENV !== 'development') return;
  if (typeof console === 'undefined' || typeof console.debug !== 'function') return;
  console.debug('[voice-trace]', event, {
    t: Math.round(performance.now()),
    ...detail,
  });
}

/**
 * Opt-in transcript text trace. Raw speech is user data, so this stays off
 * unless a developer explicitly sets NEXT_PUBLIC_VOICE_TRACE_TEXT=1 in a
 * development build. It never logs audio or assistant prompts.
 */
function voiceTraceText(
  event: string,
  text: string,
  detail?: Record<string, string | number | boolean>,
): void {
  if (process.env.NODE_ENV !== 'development') return;
  if (process.env.NEXT_PUBLIC_VOICE_TRACE_TEXT !== '1') return;
  if (typeof console === 'undefined' || typeof console.debug !== 'function') return;
  console.debug('[voice-trace-text]', event, {
    t: Math.round(performance.now()),
    text,
    ...detail,
  });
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

/** Grace after playback starts before the mic may interrupt it. */
const BARGE_IN_GRACE_MS = 350;
/** Delay before reopening a recogniser that ended on its own. */
const RECOGNITION_RESTART_DELAY_MS = 140;
/** Android needs a little longer to release and reacquire its own capture. */
const RECOGNITION_MOBILE_RESTART_DELAY_MS = 350;
/** Longer delay after a network error to avoid a tight retry loop. */
const RECOGNITION_NETWORK_RETRY_MS = 1200;
/** Ceiling for exponential retry backoff. */
const RECOGNITION_MAX_RETRY_MS = 5000;
/** Consecutive unusable sessions before automatic restarts stop. */
const RECOGNITION_MAX_RESTARTS = 5;
/** Sessions shorter than this without any result are treated as failures. */
const RECOGNITION_HEALTHY_LIFETIME_MS = 800;
/** No `start`/`audiostart` after this long means the recogniser is deaf. */
const RECOGNITION_START_TIMEOUT_MS = 2500;
/** Time allowed for the recogniser to finalise an utterance at VAD end. */
const FINALIZE_GRACE_MS = 600;
/** Mobile results may arrive later than their desktop counterparts. */
const RECOGNITION_FINALIZE_GRACE_MS = 900;
/**
 * Recovery window for an interruption-seeded turn. It is longer than the
 * default VAD silence so the normal end-of-speech detector decides first, and
 * every new recognition result resets it.
 */
const SEED_FINALIZE_MS = 1200;
/** Minimum delay between microphone reacquisition attempts. */
const MIC_RETRY_DELAY_MS = 1500;
/** How long a candidate may wait for recogniser word evidence. */
const BARGE_IN_CONFIRM_MS = 1400;
/**
 * Android recognisers can deliver their first words later than desktop ones.
 * Keep the candidate alive long enough for a real interruption to arrive
 * instead of expiring while the user is still speaking.
 */
const BARGE_IN_CONFIRM_MOBILE_MS = 2200;
/** How long words must remain credible before a words-only candidate confirms. */
const BARGE_IN_WORD_CONFIRM_MS = 140;
/** Playback gain while a candidate is still unconfirmed. */
const BARGE_IN_DUCK_GAIN = 0.35;
/** Kept text used to recognise the assistant's own echo. */
const RECENT_SPEECH_LIMIT = 400;
/**
 * Barge-in uses a stricter onset than turn-taking so a click, a cough or a
 * short noise burst does not even open a candidate.
 */
const BARGE_IN_DETECTION: VoiceActivityConfig = {
  speechThreshold: 0.08,
  onsetMs: 150,
  silenceMs: 900,
  minSpeechMs: 300,
};

const NOOP_ENDPOINT: EndpointArbiter = {
  request: () => {},
  cancel: () => {},
  current: () => null,
  remaining: () => null,
};

interface BargeCandidateState {
  source: 'vad' | 'recognition' | 'words';
  startedAt: number;
  base: number;
  ducked: boolean;
  words: string;
  wordsRange: { start: number; end: number } | null;
  expiryTimer: ReturnType<typeof setTimeout> | null;
  wordTimer: ReturnType<typeof setTimeout> | null;
}

export interface UseVoiceSessionOptions {
  onTranscript: (text: string) => void;
  onUserSpeech?: () => void;
  /** Keep recognition and the mic open between utterances (live call mode). */
  continuous?: boolean;
  /** Speak finalized answers with the local Cilla Mini engine (live call only). */
  cilla?: boolean;
  /** Injectable TTS engine, primarily for tests. */
  cillaEngine?: CillaTtsEngine | null;
  /** Local TTS voice id applied to subsequent utterances. */
  voice?: string;
  /** End-of-speech detection tuning for the live call. */
  detection?: VoiceActivityConfig;
}

export interface UseVoiceSessionReturn {
  status: AiVoiceStatus;
  /** Progressive user transcript; display only, never submitted directly. */
  partialTranscript: string;
  /** One-line repair message for the most recent empty/failed turn. */
  inputHint: string | null;
  /** Normalised microphone level (0..1), also pulsed on speech boundaries. */
  level: number;
  /**
   * Live microphone AnalyserNode for visualisers. Null while the microphone is
   * closed. Frequency data is read by the orb to drive its bass/mid/high bands.
   */
  micAnalyser: AnalyserNode | null;
  /**
   * Analyser attached to the assistant's real TTS output. Null until the local
   * speech engine is unlocked. Never routed to the speakers.
   */
  speechAnalyser: AnalyserNode | null;
  supported: boolean;
  /** True only after the recogniser reported `start`/`audiostart`. */
  recognitionStarted: boolean;
  /** Last actionable recognition failure, if any. */
  error: VoiceRecognitionError | null;
  /** Start recognition + mic level monitoring. No-op when unsupported. */
  start(): Promise<void>;
  /** Stop recognition and release the microphone. */
  stop(): void;
  /**
   * Speak text; `append` queues without cancelling the current utterance.
   * `final` marks the last streamed piece so the Cilla formatter adds the one
   * terminal period only there. Browser synthesis ignores it.
   */
  speak(text: string, append?: boolean, final?: boolean): void;
  /** Cancel synthesis; sets `interrupted` when speech was active. */
  cancelSpeech(): void;
  /** Stop while listening, barge in while speaking, otherwise start. */
  toggle(): void;
  /** Automatic call resume: never barges into speech already in progress. */
  resume(): Promise<void>;
  /** Re-arm a call after an explicit disconnect (clears the manual-stop latch). */
  beginCall(): void;
  /** Unlock output audio and start loading the local model. Call inside the activation click. */
  prepareSpeech(): void;
  /** Status of the local engine, for a minimal UI hint. */
  cillaStatus: CillaStatus;
  /** First-run download/preparation progress; null unless loading. */
  cillaProgress: CillaLoadProgress | null;
  /** Select the voice for subsequent responses (never interrupts current audio). */
  setVoice(voice: string): void;
  /** Barge in: stop playback while keeping recognition/microphone alive. */
  interrupt(): boolean;
  /** Consolidated call state for UI and orchestration. */
  callState: VoiceCallState;
  /** Explicit transition, guarded by the current session generation. */
  setCallState(next: VoiceCallState): void;
}

/**
 * Real-browser voice session: fa-IR speech recognition, fa-IR synthesis, an
 * AnalyserNode-driven level meter and deterministic voice-activity endpointing.
 *
 * Turn lifecycle:
 *   listening -> speech_start -> transcribing -> (silence) -> submit once ->
 *   listening. Assistant playback moves the session to `speaking` and always
 *   returns to `listening` when the local/browser engine finishes or fails.
 *
 * Every recogniser, stream and timer belongs to a call generation. A manual
 * stop invalidates the generation, so late callbacks cannot resurrect a closed
 * session; an explicit `beginCall()` re-arms it without a page refresh.
 */
export function useVoiceSession({
  onTranscript,
  onUserSpeech,
  continuous = false,
  cilla = false,
  cillaEngine,
  voice = 'parisa',
  detection,
}: UseVoiceSessionOptions): UseVoiceSessionReturn {
  const [status, setStatusState] = useState<AiVoiceStatus>('unsupported');
  const [level, setLevel] = useState(0);
  const [micAnalyser, setMicAnalyser] = useState<AnalyserNode | null>(null);
  const [speechAnalyser, setSpeechAnalyser] = useState<AnalyserNode | null>(null);
  const [supported, setSupported] = useState(false);
  const [cillaStatus, setCillaStatus] = useState<CillaStatus>('idle');
  const [cillaProgress, setCillaProgress] = useState<CillaLoadProgress | null>(null);
  const [callState, setCallStateState] = useState<VoiceCallState>('idle');
  const [recognitionStarted, setRecognitionStartedState] = useState(false);
  const [recognitionError, setRecognitionErrorState] =
    useState<VoiceRecognitionError | null>(null);
  /** Progressive user transcript; display only, never submitted directly. */
  const [partialTranscript, setPartialTranscriptState] = useState('');
  /** Short repair message shown when a turn produced no usable transcript. */
  const [inputHint, setInputHint] = useState<string | null>(null);

  const statusRef = useRef<AiVoiceStatus>('unsupported');
  const supportedRef = useRef(false);
  const recognitionRef = useRef<VoiceRecognition | null>(null);
  const recognitionStartedRef = useRef(false);
  const recognitionErrorRef = useRef<VoiceRecognitionError | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const contextRef = useRef<AudioContext | null>(null);
  const speechAnalyserRef = useRef<AnalyserNode | null>(null);
  const speechOutputRef = useRef<AudioNode | null>(null);
  const sourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const samplesRef = useRef<Uint8Array<ArrayBuffer> | null>(null);
  const lastLevelRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const levelLoopGenerationRef = useRef(0);
  const speakingRef = useRef(false);

  const onTranscriptRef = useRef(onTranscript);
  const onUserSpeechRef = useRef(onUserSpeech);
  const continuousRef = useRef(continuous);
  const manualStopRef = useRef(false);
  /** Prevents two start/resume/visibility paths from opening sessions in parallel. */
  const startInFlightRef = useRef(false);
  const startRef = useRef<() => Promise<void>>(() => Promise.resolve());
  const cillaModeRef = useRef(cilla);
  const cillaStatusRef = useRef<CillaStatus>('idle');
  const currentVoiceRef = useRef(voice);
  const bargeInReadyAtRef = useRef(0);
  const callGenerationRef = useRef(0);
  const callStateRef = useRef<VoiceCallState>('idle');
  const cillaEngineRef = useRef<CillaTtsEngine | null>(
    cillaEngine === undefined
      ? typeof window === 'undefined'
        ? null
        : getCillaEngine()
      : cillaEngine,
  );

  /** End-of-speech detector, fed by the same analyser as the level meter. */
  const detectorRef = useRef(createVoiceActivityDetector(detection));
  const baseSilenceMsRef = useRef(
    detection?.silenceMs ?? DEFAULT_VOICE_ACTIVITY.silenceMs,
  );
  /** Stricter detector used only while the assistant is speaking. */
  const bargeDetectorRef = useRef(createVoiceActivityDetector(BARGE_IN_DETECTION));
  /** Single source of truth for seed/finals/interim/result-base/submitted. */
  const turnRef = useRef(new VoiceTurn());
  const partialTranscriptRef = useRef('');
  const recognitionSpeechActiveRef = useRef(false);
  const turnEndingRef = useRef(false);
  /** A confirmed interruption seeded this turn; submit it if speech stalls. */
  const seededTurnRef = useRef(false);
  /** Bounded deferrals when VAD/recognition still reports active speech. */
  const seedDeferralsRef = useRef(0);
  /** Consecutive speech turns with no usable final transcript. */
  const emptyTurnsRef = useRef(0);
  /** True while an utterance is being captured (including during barge-in). */
  const turnActiveRef = useRef(false);
  const instanceResultsLengthRef = useRef(0);
  const instanceFirstResultRef = useRef('');
  /** Increments on every new/discarded/submitted turn for diagnostics/dedupe. */
  const turnEpochRef = useRef(0);
  /** Submitted utterance ids (defense in depth against duplicate finalize calls). */
  const submittedUtterancesRef = useRef<Set<number>>(new Set());
  const lastSubmittedRef = useRef<{ epoch: number; text: string } | null>(null);
  /** Text the assistant is currently speaking, used to reject its own echo. */
  const recentSpokenRef = useRef('');
  /** The single active barge-in candidate. */
  const bargeRef = useRef<BargeCandidateState | null>(null);
  /** The only owner of the end-of-utterance timer. */
  const endpointFireRef = useRef<(request: EndpointRequest) => void>(() => {});
  const endpointRef = useRef<EndpointArbiter>(NOOP_ENDPOINT);
  const restartTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const startupWatchdogRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const micPromiseRef = useRef<Promise<boolean> | null>(null);
  const micDeniedRef = useRef(false);
  const micRetryAfterRef = useRef(0);
  const trackEndedRef = useRef<(() => void) | null>(null);
  /** Android Chromium: do not open a competing app-level microphone stream. */
  const deferMicRef = useRef(false);
  /** Consecutive unusable recognition sessions (watchdog/end/network). */
  const restartFailuresRef = useRef(0);
  /** Per-instance liveness markers, reset on every new recogniser. */
  const instanceStartedAtRef = useRef(0);
  const instanceHadResultRef = useRef(false);
  const lastRecognitionEventAtRef = useRef(0);

  /** Late-bound handlers break the recognition <-> turn-state dependency cycle. */
  const startLevelLoopRef = useRef<(mode: 'listening' | 'speaking') => void>(() => {});
  const ensureMicRef = useRef<() => Promise<boolean>>(async () => false);
  const restoreListeningRef = useRef<() => void>(() => {});
  const finalizeTurnRef = useRef<() => void>(() => {});
  const finishTurnRef = useRef<(reason: 'vad' | 'recognition') => void>(() => {});
  const submitTurnRef = useRef<(text: string) => boolean>(() => false);
  const discardTurnRef = useRef<() => void>(() => {});
  const restartRecognitionRef = useRef<(delay?: number, reason?: string) => void>(() => {});

  useEffect(() => {
    deferMicRef.current = shouldDeferMicCapture();
  }, []);

  useEffect(() => {
    const arbiter = createEndpointArbiter({
      onFire: (request) => endpointFireRef.current(request),
    });
    endpointRef.current = arbiter;
    return () => {
      arbiter.cancel();
      endpointRef.current = NOOP_ENDPOINT;
    };
  }, []);

  useEffect(() => {
    onTranscriptRef.current = onTranscript;
    onUserSpeechRef.current = onUserSpeech;
    continuousRef.current = continuous;
    cillaModeRef.current = cilla;
    currentVoiceRef.current = voice;
    baseSilenceMsRef.current =
      detection?.silenceMs ?? DEFAULT_VOICE_ACTIVITY.silenceMs;
    detectorRef.current.configure(detection);
    cillaEngineRef.current?.setVoice?.(voice);
  });

  useEffect(() => {
    const secure =
      typeof window === 'undefined' || window.isSecureContext !== false;
    const hasApi = getRecognitionCtor() !== null;
    const ok = secure && hasApi;
    supportedRef.current = ok;
    let cancelled = false;
    // Defer rendering updates until after hydration to avoid a mismatch.
    queueMicrotask(() => {
      if (cancelled) return;
      setSupported(ok);
      if (!secure) {
        // HTTP LAN pages (for example http://192.168.x.x:3000) cannot use the
        // microphone or Web Speech. Say that explicitly instead of showing a
        // misleading permission error.
        setRecognitionErrorState({
          code: 'insecure-context',
          message: VOICE_ERROR_MESSAGES['insecure-context'],
        });
        statusRef.current = 'unsupported';
        setStatusState('unsupported');
        return;
      }
      if (!hasApi) {
        setRecognitionErrorState({
          code: 'service-unavailable',
          message: VOICE_ERROR_MESSAGES['service-unavailable'],
        });
        statusRef.current = 'unsupported';
        setStatusState('unsupported');
        return;
      }
      statusRef.current = 'idle';
      setStatusState('idle');
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const transition = useCallback(
    (next: VoiceCallState, generation = callGenerationRef.current): boolean => {
      if (generation !== callGenerationRef.current) return false;
      if (callStateRef.current === next) return true;
      if (!canTransition(callStateRef.current, next)) return false;
      callStateRef.current = next;
      setCallStateState(next);
      return true;
    },
    [],
  );

  /**
   * Development-only snapshot of the real capture state. The UI status alone
   * is not proof that the recogniser or the microphone track is alive.
   */
  const voiceStateDetail = useCallback((): Record<string, string | number | boolean> => {
    const stream = streamRef.current;
    const track =
      stream && typeof stream.getAudioTracks === 'function'
        ? stream.getAudioTracks()[0]
        : undefined;
    return {
      mic: Boolean(stream && analyserRef.current),
      track: track?.readyState ?? 'none',
      enabled: track?.enabled ?? false,
      ctx: contextRef.current?.state ?? 'none',
      rec: Boolean(recognitionRef.current),
      recStarted: recognitionStartedRef.current,
    };
  }, []);

  const setCallState = useCallback((next: VoiceCallState) => transition(next), [transition]);

  const changeStatus = useCallback(
    (next: AiVoiceStatus) => {
      const previous = statusRef.current;
      statusRef.current = next;
      setStatusState(next);
      if (previous !== next) {
        voiceTrace('state', { from: previous, to: next, ...voiceStateDetail() });
      }
      const mapped = callStateForVoiceStatus(next, manualStopRef.current);
      if (mapped) transition(mapped);
    },
    [transition, voiceStateDetail],
  );

  const setRecognitionStarted = useCallback((next: boolean) => {
    recognitionStartedRef.current = next;
    setRecognitionStartedState(next);
  }, []);

  const setRecognitionError = useCallback((next: VoiceRecognitionError | null) => {
    recognitionErrorRef.current = next;
    setRecognitionErrorState(next);
  }, []);

  const failRecognition = useCallback(
    (code: VoiceRecognitionErrorCode) => {
      setRecognitionError({ code, message: VOICE_ERROR_MESSAGES[code] });
      voiceDiagnostic('failure', { code });
    },
    [setRecognitionError],
  );

  const clearRecognitionError = useCallback(() => {
    if (recognitionErrorRef.current === null) return;
    setRecognitionError(null);
  }, [setRecognitionError]);

  const surfaceMicFailure = useCallback(() => {
    if (micDeniedRef.current) failRecognition('permission-denied');
    else if (typeof window !== 'undefined' && window.isSecureContext === false) {
      failRecognition('insecure-context');
    } else {
      failRecognition('mic-unavailable');
    }
    changeStatus(micDeniedRef.current ? 'unsupported' : 'error');
  }, [changeStatus, failRecognition]);

  const stopLevelLoop = useCallback(() => {
    levelLoopGenerationRef.current += 1;
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const clearTimer = useCallback((ref: { current: ReturnType<typeof setTimeout> | null }) => {
    if (ref.current !== null) {
      clearTimeout(ref.current);
      ref.current = null;
    }
  }, []);

  const clearTimers = useCallback(() => {
    endpointRef.current.cancel();
    clearTimer(restartTimerRef);
    clearTimer(startupWatchdogRef);
    const candidate = bargeRef.current;
    if (candidate) {
      if (candidate.expiryTimer !== null) clearTimeout(candidate.expiryTimer);
      if (candidate.wordTimer !== null) clearTimeout(candidate.wordTimer);
      bargeRef.current = null;
    }
  }, [clearTimer]);

  const cleanupMic = useCallback(() => {
    stopLevelLoop();
    const stream = streamRef.current;
    if (stream && trackEndedRef.current) {
      const listener = trackEndedRef.current;
      stream.getTracks().forEach((track) => {
        try {
          track.removeEventListener?.('ended', listener);
        } catch {
          // track may already be gone
        }
      });
    }
    trackEndedRef.current = null;
    sourceRef.current?.disconnect();
    sourceRef.current = null;
    analyserRef.current = null;
    samplesRef.current = null;
    setMicAnalyser(null);
    stream?.getTracks().forEach((track) => {
      try {
        track.stop();
      } catch {
        // track may already be ended
      }
    });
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
    lastLevelRef.current = 0;
    setLevel(0);
  }, [stopLevelLoop]);

  const stopRecognition = useCallback(() => {
    const recognition = recognitionRef.current;
    recognitionRef.current = null;
    if (recognition) {
      recognition.onstart = null;
      recognition.onaudiostart = null;
      recognition.onresult = null;
      recognition.onerror = null;
      recognition.onend = null;
      recognition.onspeechstart = null;
      recognition.onspeechend = null;
      recognition.onaudioend = null;
      try {
        recognition.stop();
      } catch {
        // recogniser may have already ended
      }
    }
    clearTimer(startupWatchdogRef);
    setRecognitionStarted(false);
  }, [clearTimer, setRecognitionStarted]);

  const micIsLive = useCallback((): boolean => {
    const stream = streamRef.current;
    if (!stream || !analyserRef.current || !contextRef.current) return false;
    if (contextRef.current.state === 'closed') return false;
    const tracks =
      typeof stream.getAudioTracks === 'function' ? stream.getAudioTracks() : stream.getTracks();
    if (tracks.length === 0) return false;
    return tracks.every((track) => track.readyState === undefined || track.readyState === 'live');
  }, []);

  const ensureMic = useCallback(async (): Promise<boolean> => {
    if (micIsLive()) return true;
    if (streamRef.current || analyserRef.current) cleanupMic();
    if (micDeniedRef.current) return false;
    if (performance.now() < micRetryAfterRef.current) return false;
    if (micPromiseRef.current) return micPromiseRef.current;

    const w = voiceWindow();
    const audioCtor = w?.AudioContext ?? w?.webkitAudioContext;
    if (!w || !navigator.mediaDevices?.getUserMedia || !audioCtor) return false;

    const promise = (async (): Promise<boolean> => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            // AGC keeps quiet speech above the local VAD threshold. The
            // analyser stream is independent of SpeechRecognition, so this
            // only affects turn/barge-in detection, not the recogniser itself.
            autoGainControl: true,
            channelCount: 1,
          },
        });
        if (manualStopRef.current) {
          stream.getTracks().forEach((track) => track.stop());
          return false;
        }
        const tracks =
          typeof stream.getAudioTracks === 'function'
            ? stream.getAudioTracks()
            : stream.getTracks();
        if (tracks.length === 0 || tracks.every((track) => track.readyState === 'ended')) {
          stream.getTracks().forEach((track) => track.stop());
          micRetryAfterRef.current = performance.now() + MIC_RETRY_DELAY_MS;
          return false;
        }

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
        setMicAnalyser(analyser);

        // An unexpected device unplug/revoke must never leave the UI claiming
        // the microphone is live. Reacquire once; otherwise surface the error.
        const onTrackEnded = () => {
          if (streamRef.current !== stream) return;
          cleanupMic();
          if (manualStopRef.current) return;
          if (!continuousRef.current) {
            surfaceMicFailure();
            return;
          }
          void ensureMicRef.current().then((ok) => {
            if (!ok) {
              surfaceMicFailure();
              return;
            }
            if (speakingRef.current) return;
            if (recognitionRef.current) {
              startLevelLoopRef.current('listening');
            } else {
              restartRecognitionRef.current(0);
            }
          });
        };
        trackEndedRef.current = onTrackEnded;
        tracks.forEach((track) => {
          try {
            track.addEventListener?.('ended', onTrackEnded);
          } catch {
            // older test doubles have no event target API
          }
        });

        if (context.state === 'suspended') await context.resume();
        micRetryAfterRef.current = 0;
        const firstTrack = tracks[0];
        voiceTrace('mic', {
          phase: 'ready',
          track: firstTrack?.readyState ?? 'none',
          enabled: firstTrack?.enabled ?? false,
          ctx: context.state,
        });
        return true;
      } catch (error) {
        const name = (error as { name?: string } | null)?.name;
        voiceTrace('mic', { phase: 'failed', error: name ?? 'unknown' });
        if (name === 'NotAllowedError' || name === 'SecurityError') {
          micDeniedRef.current = true;
        } else {
          micRetryAfterRef.current = performance.now() + MIC_RETRY_DELAY_MS;
        }
        cleanupMic();
        return false;
      }
    })();

    micPromiseRef.current = promise;
    try {
      return await promise;
    } finally {
      if (micPromiseRef.current === promise) micPromiseRef.current = null;
    }
  }, [cleanupMic, micIsLive, surfaceMicFailure]);

  useEffect(() => {
    ensureMicRef.current = ensureMic;
  }, [ensureMic]);

  const commitPartial = useCallback((text: string) => {
    const next = normalizeTranscript(text);
    if (next === partialTranscriptRef.current) return;
    partialTranscriptRef.current = next;
    setPartialTranscriptState(next);
  }, []);

  const discardTurn = useCallback(() => {
    turnRef.current.reset(instanceResultsLengthRef.current);
    turnEndingRef.current = false;
    turnActiveRef.current = false;
    seededTurnRef.current = false;
    seedDeferralsRef.current = 0;
    recognitionSpeechActiveRef.current = false;
    turnEpochRef.current += 1;
    endpointRef.current.cancel();
    detectorRef.current.configure({ silenceMs: baseSilenceMsRef.current });
    commitPartial('');
    voiceTrace('discard', { turn: turnEpochRef.current });
  }, [commitPartial]);

  useEffect(() => {
    discardTurnRef.current = discardTurn;
  }, [discardTurn]);

  /**
   * A seeded (interruption) turn has no VAD onset of its own, so submit it
   * after a short quiet window. Every new result resets the window; the normal
   * VAD/`onspeechend` path usually finalises first. Never cut a turn while the
   * local VAD or the recogniser still reports active speech.
   */
  const scheduleSeededFinalize = useCallback(() => {
    if (!seededTurnRef.current || turnRef.current.submitted) return;
    endpointRef.current.request({
      utteranceId: turnEpochRef.current,
      reason: 'seed-watchdog',
      delayMs: endpointDelayMs(
        turnRef.current.partialText(),
        deferMicRef.current ? RECOGNITION_FINALIZE_GRACE_MS : SEED_FINALIZE_MS,
      ),
      priority: ENDPOINT_PRIORITY['seed-watchdog'],
    });
  }, []);

  const composeTurnText = useCallback((): string => {
    // Only finalized text is ever submitted. Interim recognition results are
    // displayed by the same turn buffer but excluded here.
    return turnRef.current.finalText();
  }, []);

  /** Escalate the repair prompt after repeated empty utterances. */
  const showRepairHint = useCallback(() => {
    emptyTurnsRef.current += 1;
    setInputHint(
      emptyTurnsRef.current >= 2
        ? 'دو بار متوجه نشدم؛ کمی واضح‌تر بگو یا پیام را بنویس.'
        : 'متوجه نشدم؛ دوباره بگو.',
    );
  }, []);

  const showRepairHintRef = useRef(showRepairHint);
  useEffect(() => {
    showRepairHintRef.current = showRepairHint;
  }, [showRepairHint]);

  const cancelSpeech = useCallback(() => {
    const wasSpeaking = speakingRef.current || statusRef.current === 'speaking';
    speakingRef.current = false;
    try {
      getSynthesis()?.cancel();
    } catch {
      // synthesis may be unavailable
    }
    cillaEngineRef.current?.cancel();
    if (wasSpeaking) {
      stopLevelLoop();
      changeStatus('interrupted');
      // A live call must not stay parked in `interrupted` after an AI/TTS
      // error: recognition is still open, so re-arm the level loop here rather
      // than waiting for a UI effect with a debounce.
      if (continuousRef.current && !manualStopRef.current) {
        restoreListeningRef.current();
      }
    }
  }, [changeStatus, stopLevelLoop]);

  // Barge-in is a two-stage decision. Energy (or `onspeechstart`) only opens a
  // candidate; the recogniser must return real words that are not the
  // assistant's own echo before playback is actually interrupted.
  const interruptRef = useRef<
    (seed?: string, seedRange?: { start: number; end: number }) => boolean
  >(() => false);

  const clearBargeCandidate = useCallback((restoreGain = true) => {
    const candidate = bargeRef.current;
    bargeRef.current = null;
    if (candidate?.expiryTimer !== null && candidate?.expiryTimer !== undefined) {
      clearTimeout(candidate.expiryTimer);
    }
    if (candidate?.wordTimer !== null && candidate?.wordTimer !== undefined) {
      clearTimeout(candidate.wordTimer);
    }
    if (restoreGain && candidate?.ducked) {
      cillaEngineRef.current?.setGain?.(1, 120);
    }
  }, []);

  /**
   * A candidate stays open while the user keeps producing evidence. Refreshing
   * the window is what prevents a slow recogniser final from expiring a real
   * interruption before it can confirm.
   */
  const scheduleBargeTimeout = useCallback(() => {
    const candidate = bargeRef.current;
    if (!candidate) return;
    if (candidate.expiryTimer !== null) clearTimeout(candidate.expiryTimer);
    candidate.expiryTimer = setTimeout(() => {
      if (!bargeRef.current) return;
      bargeRef.current.expiryTimer = null;
      if (!speakingRef.current) return;
      voiceTrace('barge-candidate-timeout', {
        turn: turnEpochRef.current,
        source: bargeRef.current.source,
      });
      clearBargeCandidate(true);
      bargeDetectorRef.current.reset();
    }, deferMicRef.current ? BARGE_IN_CONFIRM_MOBILE_MS : BARGE_IN_CONFIRM_MS);
  }, [clearBargeCandidate]);

  const startBargeCandidate = useCallback(
    (source: 'vad' | 'recognition' | 'words' = 'vad', force = false) => {
      if (!speakingRef.current) return;
      const now = performance.now();
      if (!force && now < bargeInReadyAtRef.current) return;
      if (bargeRef.current) return;

      const candidate: BargeCandidateState = {
        source,
        startedAt: now,
        // Results already delivered before the user began interrupting belong
        // to the playback window (echo) and may not seed the new turn.
        base: instanceResultsLengthRef.current,
        ducked: false,
        words: '',
        wordsRange: null,
        expiryTimer: null,
        wordTimer: null,
      };
      bargeRef.current = candidate;
      candidate.ducked = true;
      // Perceived responsiveness without committing to a cancel: the user
      // hears the assistant step back while recognition confirms the words.
      cillaEngineRef.current?.setGain?.(BARGE_IN_DUCK_GAIN, 120);
      voiceTrace('barge-candidate', {
        turn: turnEpochRef.current,
        source,
      });
      scheduleBargeTimeout();
    },
    [scheduleBargeTimeout],
  );

  const confirmBargeIn = useCallback(
    (
      transcript: string,
      seedRange?: { start: number; end: number },
      force = false,
    ): boolean => {
      const candidate = bargeRef.current;
      if (!candidate) return false;
      if (!speakingRef.current) return false;
      if (!force && performance.now() < bargeInReadyAtRef.current) return false;
      if (!hasWordEvidence(transcript, { minChars: 2 })) return false;
      if (isEchoLike(transcript, recentSpokenRef.current)) {
        voiceTrace('echo-ignored', {
          turn: turnEpochRef.current,
          len: transcript.length,
        });
        voiceTraceText('echo-ignored', transcript);
        // Do not keep playback ducked for an unconfirmed echo.
        clearBargeCandidate(true);
        return false;
      }
      if (isExactEcho(transcript, recentSpokenRef.current)) {
        voiceTrace('exact-echo-ignored', {
          turn: turnEpochRef.current,
          len: transcript.length,
        });
        voiceTraceText('exact-echo-ignored', transcript);
        clearBargeCandidate(true);
        return false;
      }

      const seed = normalizeTranscript(transcript);
      if (!seed) return false;
      voiceTrace('barge-confirmed', {
        turn: turnEpochRef.current,
        len: seed.length,
        source: candidate.source,
      });
      voiceTraceText('barge-confirmed', seed, { source: candidate.source });
      // Keep the gain ducked until interrupt() resets it; this avoids a click
      // if cancellation and restoration happen in the same frame.
      clearBargeCandidate(false);
      return interruptRef.current(seed, seedRange);
    },
    [clearBargeCandidate],
  );

  /**
   * Words-only nomination. If the acoustic VAD missed the onset (quiet speech,
   * muted analyser, Android capture quirks), credible interim words still open
   * and confirm a candidate. A short debounce prevents a one-frame echo from
   * interrupting playback.
   */
  const armWordConfirmation = useCallback(
    (
      transcript: string,
      seedRange?: { start: number; end: number },
    ) => {
      const candidate = bargeRef.current;
      if (!candidate) return;
      const text = normalizeTranscript(transcript);
      if (!text) return;
      candidate.words = text;
      candidate.wordsRange = seedRange ?? null;
      // Keep the first timestamp: continuous interim updates must not postpone
      // the interruption indefinitely. The latest words are used when it fires.
      if (candidate.wordTimer !== null) return;
      candidate.wordTimer = setTimeout(() => {
        const active = bargeRef.current;
        if (!active) return;
        active.wordTimer = null;
        if (!speakingRef.current) return;
        const latest = active.words;
        if (!latest) return;
        voiceTrace('barge-word-confirm', {
          turn: turnEpochRef.current,
          len: latest.length,
        });
        confirmBargeIn(latest, active.wordsRange ?? undefined);
      }, BARGE_IN_WORD_CONFIRM_MS);
    },
    [confirmBargeIn],
  );

  const handleBargeIn = useCallback(
    (source: 'vad' | 'recognition') => {
      if (!speakingRef.current) return;
      if (performance.now() < bargeInReadyAtRef.current) return;
      if (source === 'vad') {
        // Desktop: the echo-cancelled analyser is the candidate source.
        if (deferMicRef.current) return;
        startBargeCandidate('vad');
        return;
      }
      // Android: the recogniser owns capture, so `onspeechstart` is only a
      // candidate. `onresult` supplies the word evidence that confirms it.
      if (deferMicRef.current) startBargeCandidate('recognition');
    },
    [startBargeCandidate],
  );

  const startLevelLoop = useCallback(
    (mode: 'listening' | 'speaking') => {
      stopLevelLoop();
      const loopGeneration = levelLoopGenerationRef.current;
      if (mode === 'speaking') bargeDetectorRef.current.reset();
      else detectorRef.current.reset();
      const tick = () => {
        if (loopGeneration !== levelLoopGenerationRef.current) return;
        const analyser = analyserRef.current;
        if (!analyser) {
          rafRef.current = null;
          return;
        }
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
        // Avoid a React render on every animation frame: only publish
        // meaningful changes to the level meter.
        if (Math.abs(normalized - lastLevelRef.current) > 0.01) {
          lastLevelRef.current = normalized;
          setLevel(normalized);
        }

        if (mode === 'speaking') {
          if (!speakingRef.current) {
            rafRef.current = null;
            return;
          }
          const event = bargeDetectorRef.current.update(normalized, performance.now());
          if (event) {
            voiceTrace('vad', {
              mode: 'speaking',
              event: event.type,
              rms: Number(normalized.toFixed(3)),
              threshold: bargeDetectorRef.current.threshold(),
            });
          }
          if (event?.type === 'speech_start') {
            handleBargeIn('vad');
          }
          if (!speakingRef.current) {
            rafRef.current = null;
            return;
          }
          if (loopGeneration !== levelLoopGenerationRef.current) return;
          rafRef.current = requestAnimationFrame(tick);
          return;
        }

        const event = detectorRef.current.update(normalized, performance.now());
        if (event) {
          voiceTrace('vad', {
            mode: 'listening',
            event: event.type,
            rms: Number(normalized.toFixed(3)),
            threshold: detectorRef.current.threshold(),
            accepted: event.type === 'speech_end' ? event.accepted : true,
          });
        }
        if (event?.type === 'speech_start') {
          endpointRef.current.cancel(turnEpochRef.current);
          setInputHint(null);
          detectorRef.current.configure({ silenceMs: baseSilenceMsRef.current });
          if (turnEndingRef.current) {
            // The user resumed inside the soft-commit window. This is the same
            // utterance, not a new turn: cancel the pending finalize and keep
            // the buffers.
            turnEndingRef.current = false;
          } else if (!turnActiveRef.current) {
            discardTurnRef.current();
          }
          turnActiveRef.current = true;
          // The previous answer is no longer playing; stop comparing new words
          // to it so a genuine repeat of the same phrase is not filtered.
          recentSpokenRef.current = '';
          changeStatus('transcribing');
        } else if (event?.type === 'speech_end') {
          if (!event.accepted) {
            discardTurnRef.current();
            if (continuousRef.current && !manualStopRef.current && !speakingRef.current) {
              changeStatus('listening');
              const recognition = recognitionRef.current;
              if (recognition) {
                // Discard a cough/click instead of letting it become a turn.
                try {
                  recognition.abort();
                } catch {
                  // recogniser may already be idle
                }
              } else {
                restartRecognitionRef.current(0);
              }
            }
          } else {
            finishTurnRef.current('vad');
          }
        }
        if (loopGeneration !== levelLoopGenerationRef.current) return;
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    },
    [changeStatus, handleBargeIn, stopLevelLoop],
  );

  useEffect(() => {
    startLevelLoopRef.current = startLevelLoop;
  }, [startLevelLoop]);

  const restoreListening = useCallback(() => {
    if (manualStopRef.current || !continuousRef.current) {
      stopLevelLoop();
      cleanupMic();
      changeStatus('idle');
      return;
    }
    // Anything captured while the assistant was speaking is the assistant's
    // own voice or noise. A recogniser that heard playback must never be
    // reused: its cumulative result array may still contain that echo, and
    // undelivered results can surface later as "user" text. Stop it and open a
    // fresh instance so the next turn starts from an empty array.
    clearBargeCandidate(true);
    discardTurn();
    detectorRef.current.reset();
    detectorRef.current.configure({ silenceMs: baseSilenceMsRef.current });
    bargeDetectorRef.current.reset();
    bargeInReadyAtRef.current = 0;
    recentSpokenRef.current = '';
    // This is a deliberate lifecycle transition, not a failure.
    restartFailuresRef.current = 0;
    changeStatus('listening');
    stopRecognition();
    restartRecognitionRef.current(
      deferMicRef.current ? RECOGNITION_MOBILE_RESTART_DELAY_MS : 0,
      'after-speech',
    );
  }, [
    changeStatus,
    cleanupMic,
    clearBargeCandidate,
    discardTurn,
    stopLevelLoop,
    stopRecognition,
  ]);

  useEffect(() => {
    restoreListeningRef.current = restoreListening;
  }, [restoreListening]);

  // The local engine reports its own lifecycle. Playback completion (or a
  // failed/empty utterance) always returns the call to listening.
  useEffect(() => {
    const engine = cillaEngineRef.current;
    if (!engine) return;
    engine.setHandlers({
      onStatus: (next) => {
        cillaStatusRef.current = next;
        setCillaStatus(next);
        // The preparation dialog is only for an active download.
        if (next !== 'loading') setCillaProgress(null);
      },
      onProgress: (progress) => {
        setCillaProgress(progress);
      },
      onSpeakingChange: (speaking) => {
        if (!speaking) return;
        speakingRef.current = true;
        // Anchor the echo guard to audible playback, not to when text was
        // queued: synthesis latency can exceed the grace window.
        bargeInReadyAtRef.current = performance.now() + BARGE_IN_GRACE_MS;
        bargeDetectorRef.current.reset();
        clearBargeCandidate(true);
        changeStatus('speaking');
      },
      onEnd: () => {
        if (manualStopRef.current) {
          clearBargeCandidate(true);
          cleanupMic();
          changeStatus('idle');
          return;
        }
        if (!speakingRef.current) return;
        speakingRef.current = false;
        clearBargeCandidate(true);
        restoreListeningRef.current();
      },
    });
    return () => engine.setHandlers({});
  }, [changeStatus, cleanupMic, clearBargeCandidate]);

  /**
   * Full-duplex interruption: only playback is stopped. SpeechRecognition and
   * the microphone stay alive so the user's words are captured and submitted
   * as the next turn.
   */
  const interrupt = useCallback(
    (seed?: string, seedRange?: { start: number; end: number }): boolean => {
      const wasSpeaking = speakingRef.current || statusRef.current === 'speaking';
      if (!wasSpeaking) {
        // A race can clear `speakingRef` after confirmation but before this
        // call; never leave Cilla ducked forever.
        clearBargeCandidate(true);
        return false;
      }
      speakingRef.current = false;
      stopLevelLoop();
      clearBargeCandidate(false);
      try {
        getSynthesis()?.cancel();
      } catch {
        // synthesis may be unavailable
      }
      cillaEngineRef.current?.cancel();
      bargeInReadyAtRef.current = performance.now() + BARGE_IN_GRACE_MS * 3;
      detectorRef.current.reset();
      detectorRef.current.configure({ silenceMs: baseSilenceMsRef.current });
      bargeDetectorRef.current.reset();
      // Everything captured while playback owned the mic is echo/noise. Drop
      // it before seeding the recognised interruption as a fresh turn.
      discardTurn();
      // Recognition demonstrably worked, so clear any accumulated backoff.
      restartFailuresRef.current = 0;
      if (seed) {
        const turn = turnRef.current;
        turn.seed = seed;
        turn.seedRange = seedRange ?? null;
        turn.resultBase = seedRange?.end ?? instanceResultsLengthRef.current;
        turn.submitted = false;
        turnActiveRef.current = true;
        turnEndingRef.current = false;
        seededTurnRef.current = true;
        seedDeferralsRef.current = 0;
        // Show the interrupting words immediately; they are part of the turn.
        commitPartial(turn.partialText());
      }
      voiceTrace('interrupt', {
        turn: turnEpochRef.current,
        seed: Boolean(seed),
        ...voiceStateDetail(),
      });
      onUserSpeechRef.current?.();
      changeStatus('interrupted');
      if (continuousRef.current && !manualStopRef.current) {
        // Never stop or replace recognition here: the same instance is already
        // capturing the rest of the user's sentence. The turn is submitted by
        // the normal VAD/`onspeechend` path, or by the seed timer if it stalls.
        changeStatus('listening');
        if (!recognitionRef.current) {
          restartRecognitionRef.current(0, 'after-interrupt');
        }
        if (seed) scheduleSeededFinalize();
        if (deferMicRef.current) return true;
        void ensureMic().then((ok) => {
          if (ok && !manualStopRef.current && !speakingRef.current) {
            startLevelLoop('listening');
          } else if (!ok) {
            surfaceMicFailure();
          }
        });
        return true;
      }
      // One-shot mode: nothing can capture the continuation after playback.
      if (seed) finalizeTurnRef.current();
      return true;
    },
    [
      changeStatus,
      clearBargeCandidate,
      commitPartial,
      discardTurn,
      ensureMic,
      scheduleSeededFinalize,
      startLevelLoop,
      stopLevelLoop,
      surfaceMicFailure,
      voiceStateDetail,
    ],
  );

  useEffect(() => {
    interruptRef.current = interrupt;
  }, [interrupt]);

  const openRecognition = useCallback((): boolean => {
    if (manualStopRef.current) return false;
    // Never start a second session on an already running instance.
    if (recognitionRef.current) return true;
    const Ctor = getRecognitionCtor();
    if (!Ctor) {
      failRecognition('service-unavailable');
      return false;
    }

    // Keep finals already heard if the previous recogniser ended mid-turn.
    if (!turnRef.current.submitted && turnRef.current.finals && !speakingRef.current) {
      turnRef.current.seed = joinTranscript(
        turnRef.current.seed,
        turnRef.current.finals,
      );
      turnRef.current.seedRange = null;
    }
    if (speakingRef.current) {
      // A recogniser restarted during playback exists only to catch a
      // barge-in; its earlier output is echo and must not seed a turn.
      turnRef.current.seed = '';
      turnRef.current.seedRange = null;
    }
    turnRef.current.finals = '';
    turnRef.current.interim = '';
    turnEndingRef.current = false;
    instanceStartedAtRef.current = 0;
    instanceHadResultRef.current = false;
    // A fresh recogniser has a fresh cumulative results array.
    instanceResultsLengthRef.current = 0;
    instanceFirstResultRef.current = '';
    turnRef.current.resultBase = 0;

    const generation = ++callGenerationRef.current;
    const recognition = new Ctor();
    recognition.lang = 'fa-IR';
    recognition.continuous = continuousRef.current;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;
    /** Android recognition owns the turn lifecycle because the meter is off. */
    const recognitionDriven = deferMicRef.current;

    const detach = () => {
      recognition.onstart = null;
      recognition.onaudiostart = null;
      recognition.onresult = null;
      recognition.onerror = null;
      recognition.onend = null;
      recognition.onspeechstart = null;
      recognition.onspeechend = null;
      recognition.onaudioend = null;
    };

    const markStarted = (event: string) => {
      if (generation !== callGenerationRef.current || manualStopRef.current) return;
      instanceStartedAtRef.current ||= performance.now();
      lastRecognitionEventAtRef.current = performance.now();
      clearTimer(startupWatchdogRef);
      setRecognitionStarted(true);
      clearRecognitionError();
      voiceDiagnostic(event);
      voiceTrace('recognition', {
        phase: event,
        instance: generation,
        ...voiceStateDetail(),
      });
    };

    /** Finalise a completed mobile result even if `onspeechend` was missed. */
    const scheduleFinalize = (
      delay: number,
      reason: 'recognizer-end' | 'final-result' = 'recognizer-end',
    ) => {
      endpointRef.current.request({
        utteranceId: turnEpochRef.current,
        reason,
        delayMs: delay,
        priority: ENDPOINT_PRIORITY[reason],
      });
    };

    recognition.onstart = () => markStarted('start');
    recognition.onaudiostart = () => markStarted('audiostart');

    recognition.onresult = (event) => {
      if (generation !== callGenerationRef.current || manualStopRef.current) return;
      lastRecognitionEventAtRef.current = performance.now();
      instanceHadResultRef.current = true;
      restartFailuresRef.current = 0;
      clearTimer(startupWatchdogRef);
      setRecognitionStarted(true);
      clearRecognitionError();

      // Web Speech results are cumulative within one session, but some
      // browsers/tests replace the array. Detect a reset so an old final can
      // never be mistaken for the current turn.
      const previousLength = instanceResultsLengthRef.current;
      const firstText = event.results[0]?.[0]?.transcript ?? '';
      const arrayReset =
        event.results.length < previousLength ||
        (event.results.length === previousLength &&
          previousLength > 0 &&
          firstText !== instanceFirstResultRef.current);
      instanceResultsLengthRef.current = event.results.length;
      instanceFirstResultRef.current = firstText;

      if (arrayReset) {
        if (turnRef.current.submitted) {
          turnRef.current.reset(0);
          turnEpochRef.current += 1;
        } else if (seededTurnRef.current) {
          // The recogniser replaced its result array in place. Its complete
          // text is authoritative over the interim seed captured at interrupt
          // time; keeping both would duplicate the first words.
          turnRef.current.seed = '';
          turnRef.current.finals = '';
          turnRef.current.interim = '';
          turnRef.current.seedRange = null;
          voiceTrace('seed-array-replaced', { turn: turnEpochRef.current });
        }
        turnRef.current.resultBase = 0;
      }

      // A late final from an already-submitted utterance must not re-arm a
      // turn or leak into the next one. A genuinely new appended result is
      // allowed even when a browser reports resultIndex=0 for it.
      if (turnRef.current.submitted) {
        let appended = '';
        for (let i = previousLength; i < event.results.length; i += 1) {
          appended = appendResult(
            appended,
            event.results[i]?.[0]?.transcript ?? '',
          );
        }
        const hasNewResults = appended.trim().length > 0;
        if (event.resultIndex < previousLength && !hasNewResults) {
          voiceTrace('obsolete-result', {
            turn: turnEpochRef.current,
            index: event.resultIndex,
          });
          return;
        }
        turnRef.current.reset(previousLength);
        turnEpochRef.current += 1;
      }

      // Reconcile an interruption seed when the recogniser finalizes the same
      // result indexes. Replace, never append.
      const seedRange = turnRef.current.seedRange;
      if (seedRange && !arrayReset && event.results.length > seedRange.start) {
        let finalSeed = '';
        let allFinal = true;
        for (let i = seedRange.start; i < Math.min(seedRange.end, event.results.length); i += 1) {
          const result = event.results[i];
          const text = result?.[0]?.transcript ?? '';
          if (!result || !text) {
            allFinal = false;
            continue;
          }
          if (!result.isFinal) allFinal = false;
          finalSeed = appendResult(finalSeed, text);
        }
        if (allFinal && finalSeed.trim()) {
          turnRef.current.replaceSeed(finalSeed);
          voiceTrace('seed-reconciled', {
            turn: turnEpochRef.current,
            len: finalSeed.length,
          });
        }
        turnRef.current.resultBase = Math.max(
          turnRef.current.resultBase,
          seedRange.end,
        );
      }

      const base = turnRef.current.resultBase;
      let finals = '';
      let interim = '';
      for (let i = base; i < event.results.length; i += 1) {
        const result = event.results[i];
        const text = result[0]?.transcript ?? '';
        // Never filter the user's turn here. Echo is handled by turn isolation
        // (fresh recogniser after playback) and by the barge-in decision, not
        // by deleting words that happen to overlap the assistant's answer.
        if (!text) continue;
        if (result.isFinal) finals = appendResult(finals, text);
        else interim = appendResult(interim, text);
      }

      const candidateText = normalizeTranscript(`${finals} ${interim}`);
      voiceTrace('result', {
        turn: turnEpochRef.current,
        generation,
        index: event.resultIndex,
        length: event.results.length,
        base,
        reset: arrayReset,
        final: Boolean(finals),
        interim: Boolean(interim),
        len: candidateText.length,
        speaking: speakingRef.current,
        decision: speakingRef.current
          ? 'barge-evidence'
          : candidateText
            ? 'turn'
            : 'ignored',
      });

      if (speakingRef.current) {
        // Playback owns the lifecycle. Only the results that changed in *this*
        // event (from `resultIndex`) are barge-in evidence; anything before it
        // belongs to the assistant's playback window and must never seed the
        // user's next turn.
        const candidateBase = bargeRef.current?.base ?? 0;
        let evidence = '';
        let evidenceFinal = false;
        let evidenceStart = Math.max(
          0,
          Math.max(event.resultIndex, turnRef.current.resultBase, candidateBase),
        );
        // Recognition can deliver the user's first interim just before the VAD
        // candidate opens. Include that in-progress result, but never a final
        // result from the playback window.
        if (evidenceStart === candidateBase && evidenceStart > 0) {
          const previous = event.results[evidenceStart - 1];
          if (previous && !previous.isFinal) evidenceStart -= 1;
        }
        for (let i = evidenceStart; i < event.results.length; i += 1) {
          const result = event.results[i];
          const text = result[0]?.transcript ?? '';
          if (!text) continue;
          // Near-verbatim replay of the answer is likely speaker echo. This
          // narrow guard only affects the interruption decision.
          if (isEchoLike(text, recentSpokenRef.current)) {
            voiceTrace('barge-echo-evidence', {
              turn: turnEpochRef.current,
              len: text.length,
            });
            voiceTraceText('barge-echo-evidence', text);
            continue;
          }
          evidence = appendResult(evidence, text);
          if (result.isFinal) evidenceFinal = true;
        }
        const evidenceText = normalizeTranscript(evidence);
        const evidenceRange = {
          start: evidenceStart,
          end: event.results.length,
        };
        if (isStopWord(evidenceText)) {
          // "بس/صبر کن" is an explicit cancel: do not wait for the normal
          // 140ms/1400ms candidate windows.
          if (!bargeRef.current) startBargeCandidate('words', true);
          if (bargeRef.current) {
            scheduleBargeTimeout();
            voiceTrace('barge-stop-word', {
              turn: turnEpochRef.current,
              len: evidenceText.length,
            });
            voiceTraceText('barge-stop-word', evidenceText);
            confirmBargeIn(evidenceText, evidenceRange, true);
          }
          return;
        }
        if (isBackchannel(evidenceText)) {
          // "آره/اوهوم/باشه" while the assistant is speaking is an
          // acknowledgement, not a request to stop.
          if (bargeRef.current) clearBargeCandidate(true);
          voiceTrace('backchannel-ignored', {
            turn: turnEpochRef.current,
            len: evidenceText.length,
          });
          voiceTraceText('backchannel-ignored', evidenceText);
          return;
        }
        if (hasWordEvidence(evidenceText, { minChars: 2 })) {
          if (!bargeRef.current) {
            // No acoustic candidate (missed VAD / muted analyser / Android):
            // credible words themselves nominate the interruption. A short
            // exact replay of Cilla's own words never nominates one.
            if (isExactEcho(evidenceText, recentSpokenRef.current)) {
              voiceTrace('word-echo-nomination-ignored', {
                turn: turnEpochRef.current,
                len: evidenceText.length,
              });
              voiceTraceText('word-echo-nomination-ignored', evidenceText);
              return;
            }
            startBargeCandidate('words');
          }
          if (bargeRef.current) {
            scheduleBargeTimeout();
            if (bargeRef.current.source === 'words') {
              armWordConfirmation(evidenceText, evidenceRange);
            } else {
              confirmBargeIn(evidenceText, evidenceRange);
            }
          }
        } else if (evidenceText) {
          voiceTrace('barge-evidence-wait', {
            turn: turnEpochRef.current,
            len: evidenceText.length,
            final: evidenceFinal,
          });
          voiceTraceText('barge-evidence-wait', evidenceText, {
            final: evidenceFinal,
          });
        }
        return;
      }

      if (!candidateText) {
        if (seededTurnRef.current) {
          commitPartial(turnRef.current.partialText());
        }
        return;
      }
      setInputHint(null);
      turnRef.current.finals = finals.trim();
      turnRef.current.interim = interim.trim();
      detectorRef.current.configure({
        silenceMs: adaptiveSilenceMs(
          turnRef.current.partialText(),
          baseSilenceMsRef.current,
        ),
      });
      // If a new interim continuation arrives after a final-only fallback was
      // scheduled, the user is still speaking: wait for the next endpoint.
      if (interim && !finals) {
        const pending = endpointRef.current.current();
        if (turnEndingRef.current || pending?.reason === 'final-result') {
          endpointRef.current.cancel(turnEpochRef.current);
          turnEndingRef.current = false;
        }
      }
      turnActiveRef.current = true;
      commitPartial(turnRef.current.partialText());
      changeStatus('transcribing');
      if (seededTurnRef.current) {
        seedDeferralsRef.current = 0;
        scheduleSeededFinalize();
      }
      if (turnEndingRef.current && (finals || turnRef.current.seed)) {
        finalizeTurnRef.current();
        return;
      }
      // On Android the browser can end the session without `onspeechend`.
      // Give the final result a mobile-sized window before submitting.
      if (recognitionDriven && finals) {
        turnEndingRef.current = true;
        scheduleFinalize(
          endpointDelayMs(
            turnRef.current.partialText(),
            RECOGNITION_FINALIZE_GRACE_MS,
          ),
          'final-result',
        );
        return;
      }
      // Desktop fallback: a final arrived but the local VAD never produced
      // speech_end. Submit after a short grace unless VAD says speech is ongoing.
      if (!recognitionDriven && finals && !turnEndingRef.current) {
        if (!detectorRef.current.isSpeaking()) {
          endpointRef.current.request({
            utteranceId: turnEpochRef.current,
            reason: 'final-result',
            delayMs: endpointDelayMs(
              turnRef.current.partialText(),
              FINALIZE_GRACE_MS,
            ),
            priority: ENDPOINT_PRIORITY['final-result'],
          });
        }
      }
    };

    recognition.onerror = (event) => {
      if (generation !== callGenerationRef.current) return;
      lastRecognitionEventAtRef.current = performance.now();
      voiceDiagnostic('error', { code: event.error });
      if (recognitionRef.current === recognition) recognitionRef.current = null;
      clearTimer(startupWatchdogRef);
      setRecognitionStarted(false);
      recognitionSpeechActiveRef.current = false;
      detach();
      commitPartial('');
      endpointRef.current.cancel();
      if (manualStopRef.current) return;

      const pendingText = composeTurnText();
      const finishPending = (): boolean => {
        if (!pendingText || turnRef.current.submitted) return false;
        finishTurnRef.current('recognition');
        return true;
      };
      const restartAfterError = (delay: number, reason: string) => {
        turnEndingRef.current = false;
        discardTurnRef.current();
        restartRecognitionRef.current(delay, reason);
      };

      switch (event.error) {
        case 'not-allowed':
          failRecognition('permission-denied');
          cleanupMic();
          changeStatus('unsupported');
          return;
        case 'service-not-allowed':
          failRecognition('service-unavailable');
          cleanupMic();
          changeStatus('unsupported');
          return;
        case 'language-not-supported':
          failRecognition('language-unsupported');
          cleanupMic();
          changeStatus('unsupported');
          return;
        case 'audio-capture':
          failRecognition('mic-unavailable');
          cleanupMic();
          changeStatus('error');
          return;
        case 'no-speech':
          if (finishPending()) return;
          if (continuousRef.current) {
            restartAfterError(
              deferMicRef.current
                ? RECOGNITION_MOBILE_RESTART_DELAY_MS
                : RECOGNITION_RESTART_DELAY_MS,
              'no-speech',
            );
            return;
          }
          discardTurnRef.current();
          failRecognition('no-speech');
          changeStatus('error');
          return;
        case 'aborted':
          if (finishPending()) return;
          if (continuousRef.current) {
            restartAfterError(
              deferMicRef.current
                ? RECOGNITION_MOBILE_RESTART_DELAY_MS
                : RECOGNITION_RESTART_DELAY_MS,
              'aborted',
            );
            return;
          }
          discardTurnRef.current();
          failRecognition('recognition-ended');
          changeStatus('error');
          return;
        case 'network':
          if (finishPending()) return;
          restartFailuresRef.current += 1;
          if (!continuousRef.current || restartFailuresRef.current >= RECOGNITION_MAX_RESTARTS) {
            discardTurnRef.current();
            failRecognition('network');
            changeStatus('error');
            return;
          }
          restartAfterError(RECOGNITION_NETWORK_RETRY_MS, 'network');
          return;
        default:
          if (finishPending()) return;
          discardTurnRef.current();
          failRecognition('recognition-ended');
          changeStatus(mapRecognitionError(event.error));
          return;
      }
    };

    recognition.onspeechstart = () => {
      if (generation !== callGenerationRef.current || manualStopRef.current) return;
      lastRecognitionEventAtRef.current = performance.now();
      instanceHadResultRef.current = true;
      restartFailuresRef.current = 0;
      recognitionSpeechActiveRef.current = true;
      endpointRef.current.cancel(turnEpochRef.current);
      setInputHint(null);
      voiceDiagnostic('speechstart');
      if (speakingRef.current) {
        // Energy alone is never evidence. On Android the recogniser is the
        // only signal, so open a candidate and wait for onresult words.
        if (deferMicRef.current) handleBargeIn('recognition');
        return;
      }
      if (turnRef.current.submitted) {
        // Web Speech confirmed a new utterance even if the analyser missed the
        // onset (e.g. the tab was hidden). Re-arm the turn exactly once and
        // ignore results that belong to the previous utterance.
        turnRef.current.reset(instanceResultsLengthRef.current);
        turnEpochRef.current += 1;
      } else if (turnEndingRef.current) {
        // The recogniser resumed inside the soft-commit window; continue the
        // same utterance instead of submitting the old partial text.
        endpointRef.current.cancel(turnEpochRef.current);
        turnEndingRef.current = false;
      }
      if (!turnActiveRef.current) commitPartial('');
      turnActiveRef.current = true;
      // A new utterance is no longer comparing its words to the last answer.
      recentSpokenRef.current = '';
      changeStatus('transcribing');
    };

    recognition.onspeechend = () => {
      if (generation !== callGenerationRef.current || manualStopRef.current) return;
      lastRecognitionEventAtRef.current = performance.now();
      recognitionSpeechActiveRef.current = false;
      voiceDiagnostic('speechend');
      if (!recognitionDriven || speakingRef.current || turnRef.current.submitted) return;
      // Do not submit interim text here: a final result may still be pending.
      turnEndingRef.current = true;
      scheduleFinalize(
        endpointDelayMs(
          turnRef.current.partialText(),
          RECOGNITION_FINALIZE_GRACE_MS,
        ),
      );
    };

    recognition.onaudioend = () => {
      if (generation !== callGenerationRef.current) return;
      lastRecognitionEventAtRef.current = performance.now();
      voiceDiagnostic('audioend');
    };

    recognition.onend = () => {
      if (generation !== callGenerationRef.current) return;
      if (recognitionRef.current === recognition) recognitionRef.current = null;
      lastRecognitionEventAtRef.current = performance.now();
      clearTimer(startupWatchdogRef);
      setRecognitionStarted(false);
      recognitionSpeechActiveRef.current = false;
      voiceDiagnostic('end', {
        continuous: continuousRef.current,
        turnEnding: turnEndingRef.current,
      });
      voiceTrace('recognition', {
        phase: 'end',
        instance: generation,
        ended: true,
        ...voiceStateDetail(),
      });
      if (manualStopRef.current) return;

      // Playback owns the lifecycle while the assistant is speaking. Keep a
      // recogniser alive so a real user interruption can still be confirmed;
      // the TTS completion handler reopens it if it ends at the wrong time.
      if (speakingRef.current) {
        if (continuousRef.current) {
          restartRecognitionRef.current(
            deferMicRef.current
              ? RECOGNITION_MOBILE_RESTART_DELAY_MS
              : RECOGNITION_RESTART_DELAY_MS,
            'speaking-end',
          );
        }
        return;
      }

      if (turnEndingRef.current) {
        finishTurnRef.current('recognition');
        return;
      }

      const text = composeTurnText();
      if (text && !turnRef.current.submitted) {
        // The browser ended the session after speech: treat it as the end of
        // the utterance instead of dropping what was heard.
        finishTurnRef.current('recognition');
        return;
      }

      endpointRef.current.cancel(turnEpochRef.current);
      // A session that ended without a usable final result must not leave an
      // interim bubble on screen.
      if (
        !turnRef.current.submitted &&
        (turnActiveRef.current || turnRef.current.partialText().length > 0)
      ) {
        voiceTrace('repair-prompt', { turn: turnEpochRef.current });
        showRepairHintRef.current();
      }
      if (!turnRef.current.submitted) commitPartial('');

      if (!continuousRef.current) {
        // Only surface "no speech" when the one-shot session ended without a
        // completed turn; a submitted turn already moved the UI to idle.
        if (!turnRef.current.submitted && !instanceHadResultRef.current) {
          failRecognition('no-speech');
        }
        turnActiveRef.current = false;
        changeStatus('idle');
        return;
      }

      // Automatic end is normal on Android (`continuous` is ignored there).
      // Only rapid, result-less sessions count as failures so a live call can
      // retry forever after real conversations but not spin on a broken mic.
      const livedMs =
        instanceStartedAtRef.current > 0
          ? performance.now() - instanceStartedAtRef.current
          : 0;
      const healthy =
        instanceHadResultRef.current || livedMs >= RECOGNITION_HEALTHY_LIFETIME_MS;
      if (healthy) {
        restartFailuresRef.current = 0;
      } else {
        restartFailuresRef.current += 1;
        if (restartFailuresRef.current >= RECOGNITION_MAX_RESTARTS) {
          failRecognition('recognition-ended');
          changeStatus('error');
          return;
        }
      }
      restartRecognitionRef.current(
        deferMicRef.current
          ? RECOGNITION_MOBILE_RESTART_DELAY_MS
          : RECOGNITION_RESTART_DELAY_MS,
        'session-end',
      );
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
      // A recogniser that never reports start/audio start is deaf. Destroy it
      // and retry once before surfacing a failure.
      startupWatchdogRef.current = setTimeout(() => {
        if (generation !== callGenerationRef.current) return;
        if (recognitionRef.current !== recognition) return;
        if (instanceStartedAtRef.current > 0) return;
        voiceDiagnostic('startup-timeout');
        stopRecognition();
        restartFailuresRef.current += 1;
        if (restartFailuresRef.current >= RECOGNITION_MAX_RESTARTS) {
          failRecognition('recognition-ended');
          changeStatus('error');
          return;
        }
        if (continuousRef.current) {
          restartRecognitionRef.current(
            RECOGNITION_RESTART_DELAY_MS,
            'startup-timeout',
          );
        } else {
          failRecognition('start-failed');
          changeStatus('error');
        }
      }, RECOGNITION_START_TIMEOUT_MS);
      return true;
    } catch {
      recognitionRef.current = null;
      clearTimer(startupWatchdogRef);
      detach();
      voiceDiagnostic('start-failed');
      failRecognition('start-failed');
      return false;
    }
  }, [
    armWordConfirmation,
    changeStatus,
    cleanupMic,
    clearBargeCandidate,
    clearRecognitionError,
    clearTimer,
    commitPartial,
    composeTurnText,
    confirmBargeIn,
    failRecognition,
    handleBargeIn,
    scheduleBargeTimeout,
    scheduleSeededFinalize,
    setRecognitionStarted,
    startBargeCandidate,
    stopRecognition,
    voiceStateDetail,
  ]);

  const start = useCallback(async () => {
    if (!supportedRef.current) return;
    if (startInFlightRef.current) return;
    startInFlightRef.current = true;
    try {
      manualStopRef.current = false;
      clearRecognitionError();
      emptyTurnsRef.current = 0;
    if (statusRef.current === 'speaking') {
      // Barge in without killing the recogniser that is capturing the user.
      interrupt();
      return;
    }

    if (statusRef.current === 'listening' || statusRef.current === 'transcribing') {
      // Open the recogniser before any async permission work so a user gesture
      // is still active. Recognition must not be gated on the meter's stream.
      if (!recognitionRef.current) {
        if (!openRecognition()) {
          changeStatus('error');
          return;
        }
        changeStatus('listening');
      }
      if (deferMicRef.current) {
        cleanupMic();
        return;
      }
      const ok = await ensureMic();
      if (!ok) {
        surfaceMicFailure();
        return;
      }
      startLevelLoop('listening');
      return;
    }

    callGenerationRef.current += 1;
    stopRecognition();
    clearBargeCandidate(true);
    clearTimers();
    discardTurn();
    detectorRef.current.reset();
    bargeInReadyAtRef.current = 0;
    // Android Chromium: the recogniser owns the microphone. Opening our own
    // stream here would contend with it and can leave the recogniser deaf.
    if (deferMicRef.current) cleanupMic();
    changeStatus('listening');

    if (!openRecognition()) {
      changeStatus('error');
      return;
    }
    if (deferMicRef.current) return;

    const ok = await ensureMic();
    if (!ok) {
      stopRecognition();
      surfaceMicFailure();
      return;
    }
    startLevelLoop('listening');
    } finally {
      startInFlightRef.current = false;
    }
  }, [
    changeStatus,
    clearBargeCandidate,
    clearRecognitionError,
    clearTimers,
    cleanupMic,
    discardTurn,
    ensureMic,
    interrupt,
    openRecognition,
    startLevelLoop,
    stopRecognition,
    surfaceMicFailure,
  ]);

  useEffect(() => {
    startRef.current = () => start();
  }, [start]);

  const submitTurn = useCallback(
    (text: string): boolean => {
      const trimmed = normalizeTranscript(text);
      if (!trimmed) return false;
      const utteranceId = turnEpochRef.current;
      if (turnRef.current.submitted || submittedUtterancesRef.current.has(utteranceId)) {
        voiceTrace('duplicate-submit', {
          turn: utteranceId,
          len: trimmed.length,
        });
        return false;
      }
      // The same transcript may legitimately be repeated in a *later* turn,
      // but never twice inside the current one.
      if (
        lastSubmittedRef.current?.epoch === utteranceId &&
        lastSubmittedRef.current.text === trimmed
      ) {
        voiceTrace('duplicate-submit', {
          turn: utteranceId,
          len: trimmed.length,
        });
        return false;
      }
      lastSubmittedRef.current = { epoch: utteranceId, text: trimmed };
      submittedUtterancesRef.current.add(utteranceId);
      if (submittedUtterancesRef.current.size > 32) {
        const oldest = submittedUtterancesRef.current.values().next().value;
        if (oldest !== undefined) submittedUtterancesRef.current.delete(oldest);
      }
      turnRef.current.markSubmitted(instanceResultsLengthRef.current);
      turnEndingRef.current = false;
      turnActiveRef.current = false;
      seededTurnRef.current = false;
      seedDeferralsRef.current = 0;
      turnEpochRef.current += 1;
      recognitionSpeechActiveRef.current = false;
      detectorRef.current.reset();
      detectorRef.current.configure({ silenceMs: baseSilenceMsRef.current });
      endpointRef.current.cancel();
      commitPartial('');
      emptyTurnsRef.current = 0;
      setInputHint(null);
      voiceTrace('submit', {
        turn: turnEpochRef.current,
        len: trimmed.length,
        speaking: speakingRef.current,
      });

      changeStatus('transcribing');
      voiceTraceText('submit', trimmed, { turn: utteranceId, len: trimmed.length });
      onTranscriptRef.current(trimmed);

      if (continuousRef.current && !manualStopRef.current) {
        changeStatus('listening');
        startLevelLoopRef.current('listening');
      } else {
        cleanupMic();
        changeStatus('idle');
      }
      return true;
    },
    [changeStatus, cleanupMic, commitPartial],
  );

  useEffect(() => {
    submitTurnRef.current = submitTurn;
  }, [submitTurn]);

  const finalizeTurn = useCallback(() => {
    endpointRef.current.cancel();
    turnEndingRef.current = false;
    const hadSpeech =
      turnActiveRef.current || turnRef.current.partialText().length > 0;
    const text = composeTurnText();
    const submitted = text ? submitTurn(text) : false;
    voiceTrace('finalize', {
      turn: turnEpochRef.current,
      len: text.length,
      submitted,
    });

    if (!submitted) {
      if (!text && hadSpeech) {
        voiceTrace('repair-prompt', { turn: turnEpochRef.current });
        showRepairHintRef.current();
      }
      discardTurn();
      if (continuousRef.current && !manualStopRef.current && !speakingRef.current) {
        changeStatus('listening');
        if (recognitionRef.current) startLevelLoopRef.current('listening');
        else restartRecognitionRef.current(0);
      }
      return;
    }

    if (continuousRef.current && !manualStopRef.current && !speakingRef.current) {
      if (!recognitionRef.current) restartRecognitionRef.current(0);
    }
  }, [changeStatus, composeTurnText, discardTurn, submitTurn]);

  useEffect(() => {
    finalizeTurnRef.current = finalizeTurn;
  }, [finalizeTurn]);

  const finishTurn = useCallback(
    (reason: 'vad' | 'recognition') => {
      if (manualStopRef.current || turnRef.current.submitted) return;
      turnEndingRef.current = true;
      const text = composeTurnText();
      const hasFinal = Boolean(
        turnRef.current.seed.trim() || turnRef.current.finals.trim(),
      );

      if (reason === 'vad') {
        // Ask the recogniser to finalise now; the VAD already decided the turn.
        try {
          recognitionRef.current?.stop();
        } catch {
          // recogniser may already be idle
        }
      }

      const baseDelay =
        reason === 'recognition' && !deferMicRef.current
          ? FINALIZE_GRACE_MS
          : deferMicRef.current
            ? RECOGNITION_FINALIZE_GRACE_MS
            : FINALIZE_GRACE_MS;
      const endpointText = text || turnRef.current.partialText();
      const hint = endpointHint(endpointText);

      if (text && hasFinal && !hint.continuation) {
        finalizeTurn();
        return;
      }

      endpointRef.current.request({
        utteranceId: turnEpochRef.current,
        reason: reason === 'vad' ? 'vad-end' : 'onend',
        delayMs: endpointDelayMs(endpointText, baseDelay),
        priority:
          reason === 'vad'
            ? ENDPOINT_PRIORITY['vad-end']
            : ENDPOINT_PRIORITY.onend,
      });
    },
    [composeTurnText, finalizeTurn],
  );

  useEffect(() => {
    finishTurnRef.current = finishTurn;
  }, [finishTurn]);

  /** Single callback for every accepted end-of-utterance request. */
  const handleEndpoint = useCallback(
    (request: EndpointRequest) => {
      if (request.utteranceId !== turnEpochRef.current) return;
      if (turnRef.current.submitted) return;
      if (request.reason === 'seed-watchdog' && seededTurnRef.current) {
        if (
          (detectorRef.current.isSpeaking() || recognitionSpeechActiveRef.current) &&
          seedDeferralsRef.current < 3
        ) {
          seedDeferralsRef.current += 1;
          voiceTrace('seed-finalize-deferred', {
            turn: turnEpochRef.current,
            attempt: seedDeferralsRef.current,
          });
          scheduleSeededFinalize();
          return;
        }
      }
      voiceTrace('endpoint-fire', {
        turn: turnEpochRef.current,
        reason: request.reason,
      });
      finalizeTurnRef.current();
    },
    [scheduleSeededFinalize],
  );

  useEffect(() => {
    endpointFireRef.current = handleEndpoint;
  }, [handleEndpoint]);

  const reopenRecognition = useCallback((): boolean => {
    if (!continuousRef.current || manualStopRef.current) {
      return false;
    }
    if (recognitionRef.current) return true;
    if (turnEndingRef.current && !speakingRef.current) return false;
    if (!openRecognition()) {
      // `openRecognition` already surfaced the failure. Retry with backoff a
      // bounded number of times before parking the UI in an error state.
      restartFailuresRef.current += 1;
      if (
        restartFailuresRef.current < RECOGNITION_MAX_RESTARTS &&
        !manualStopRef.current
      ) {
        restartRecognitionRef.current(
          RECOGNITION_RESTART_DELAY_MS,
          'reopen-failed',
        );
      } else {
        changeStatus('error');
      }
      return false;
    }
    // During playback the recogniser exists only to confirm a barge-in; it
    // must not steal the UI state or start a second level loop.
    if (speakingRef.current) return true;
    changeStatus('listening');
    if (deferMicRef.current) return true;
    void ensureMic().then((ok) => {
      if (ok && !manualStopRef.current && !speakingRef.current && recognitionRef.current) {
        startLevelLoopRef.current('listening');
      } else if (!ok) {
        surfaceMicFailure();
      }
    });
    return true;
  }, [changeStatus, ensureMic, openRecognition, surfaceMicFailure]);

  const restartRecognition = useCallback(
    (delay = RECOGNITION_RESTART_DELAY_MS, reason = 'session-end') => {
      if (
        !continuousRef.current ||
        manualStopRef.current ||
        recognitionRef.current ||
        (turnEndingRef.current && !speakingRef.current)
      ) {
        return;
      }
      clearTimer(restartTimerRef);
      // Exponential backoff keeps a broken recogniser from spinning while
      // still letting a normal live call reopen immediately.
      const attempt = Math.max(0, restartFailuresRef.current - 1);
      const wait =
        delay <= 0 ? 0 : Math.min(delay * 2 ** attempt, RECOGNITION_MAX_RETRY_MS);
      voiceDiagnostic('restart', {
        reason,
        attempt,
        wait,
      });
      voiceTrace('recognition', {
        phase: 'restart',
        reason,
        wait,
        ...voiceStateDetail(),
      });
      if (wait <= 0) {
        reopenRecognition();
        return;
      }
      restartTimerRef.current = setTimeout(() => {
        restartTimerRef.current = null;
        reopenRecognition();
      }, wait);
    },
    [clearTimer, reopenRecognition, voiceStateDetail],
  );

  useEffect(() => {
    restartRecognitionRef.current = restartRecognition;
  }, [restartRecognition]);

  const stop = useCallback(() => {
    if (!supportedRef.current) return;
    manualStopRef.current = true;
    callGenerationRef.current += 1;
    transition('paused', callGenerationRef.current);
    discardTurn();
    detectorRef.current.reset();
    detectorRef.current.configure({ silenceMs: baseSilenceMsRef.current });
    bargeDetectorRef.current.reset();
    clearBargeCandidate(true);
    recentSpokenRef.current = '';
    clearTimers();
    bargeInReadyAtRef.current = Number.POSITIVE_INFINITY;
    restartFailuresRef.current = 0;
    stopRecognition();
    cleanupMic();
    setRecognitionError(null);
    setInputHint(null);
    speakingRef.current = false;
    try {
      getSynthesis()?.cancel();
    } catch {
      // ignore
    }
    cillaEngineRef.current?.cancel();
    if (statusRef.current !== 'unsupported') changeStatus('idle');
  }, [
    changeStatus,
    cleanupMic,
    clearBargeCandidate,
    clearTimers,
    discardTurn,
    setRecognitionError,
    stopRecognition,
    transition,
  ]);

  /** Automatic restarts must not interrupt the answer currently being spoken. */
  const resume = useCallback(async () => {
    if (manualStopRef.current || statusRef.current === 'speaking') return;
    if (statusRef.current === 'unsupported') return;

    if (statusRef.current === 'interrupted' && recognitionRef.current) {
      changeStatus('listening');
      if (deferMicRef.current) return;
      const ok = await ensureMic();
      if (!ok) {
        surfaceMicFailure();
        return;
      }
      startLevelLoop('listening');
      return;
    }

    if (statusRef.current === 'listening' || statusRef.current === 'transcribing') {
      if (deferMicRef.current) {
        // The recogniser owns capture; only recreate a session that ended.
        if (!recognitionRef.current && !turnEndingRef.current) {
          restartRecognition(0, 'resume');
        }
        return;
      }
      // The track may have ended without a status change; verify real audio.
      if (!micIsLive()) {
        const ok = await ensureMic();
        if (!ok) {
          surfaceMicFailure();
          return;
        }
        startLevelLoop('listening');
      }
      if (!recognitionRef.current && !turnEndingRef.current) {
        restartRecognition(0);
      }
      return;
    }

    await start();
  }, [
    changeStatus,
    ensureMic,
    micIsLive,
    restartRecognition,
    start,
    startLevelLoop,
    surfaceMicFailure,
  ]);

  /**
   * Explicit re-arm from the call button: clears a previous manual stop and
   * starts recognition synchronously inside the user's activation gesture.
   * The live-call `continuous` flag is set immediately so the first recogniser
   * does not wait for the next render/effect.
   */
  const beginCall = useCallback(() => {
    continuousRef.current = true;
    manualStopRef.current = false;
    micDeniedRef.current = false;
    micRetryAfterRef.current = 0;
    bargeInReadyAtRef.current = 0;
    restartFailuresRef.current = 0;
    detectorRef.current.reset();
    detectorRef.current.configure({ silenceMs: baseSilenceMsRef.current });
    bargeDetectorRef.current.reset();
    clearBargeCandidate(true);
    recentSpokenRef.current = '';
    recognitionSpeechActiveRef.current = false;
    commitPartial('');
    setInputHint(null);
    clearRecognitionError();
    // An explicit click may retry after a permission failure that previously
    // mapped to `unsupported`; the auto-resume effect ignores that status.
    if (statusRef.current === 'unsupported' && supportedRef.current) {
      changeStatus('idle');
    }
    if (callStateRef.current === 'paused') transition('preparing');
    // Must stay synchronous relative to the click event: `start()` calls
    // `recognition.start()` before its first `await`.
    void start();
  }, [changeStatus, clearBargeCandidate, clearRecognitionError, commitPartial, start, transition]);

  /** Applies to the next utterance only; never interrupts current playback. */
  const setVoice = useCallback((nextVoice: string) => {
    currentVoiceRef.current = nextVoice;
    cillaEngineRef.current?.setVoice?.(nextVoice);
  }, []);

  /** Attach a passive analyser to the TTS master output (routing is unchanged). */
  const attachSpeechAnalyser = useCallback((engine: CillaTtsEngine) => {
    const output = engine.getOutputNode?.();
    if (!output) return;
    const current = speechAnalyserRef.current;
    if (current && current.context === output.context && speechOutputRef.current === output) return;
    try {
      if (current) {
        speechOutputRef.current?.disconnect(current);
        current.disconnect();
      }
      const analyser = output.context.createAnalyser();
      analyser.fftSize = 1024;
      output.connect(analyser);
      speechAnalyserRef.current = analyser;
      speechOutputRef.current = output;
      setSpeechAnalyser(analyser);
    } catch {
      // Visualisation is optional and must never interrupt playback.
    }
  }, []);

  const detachSpeechAnalyser = useCallback(() => {
    const analyser = speechAnalyserRef.current;
    const output = speechOutputRef.current;
    speechAnalyserRef.current = null;
    speechOutputRef.current = null;
    setSpeechAnalyser(null);
    if (!analyser) return;
    try {
      output?.disconnect(analyser);
    } catch {
      // the input may already be disconnected
    }
    try {
      analyser.disconnect();
    } catch {
      // the context may already be closed
    }
  }, []);

  /** Called synchronously from the Voice Call activation click. */
  const prepareSpeech = useCallback(() => {
    const engine = cillaEngineRef.current;
    if (!engine) return;
    transition('preparing');
    engine.unlock();
    attachSpeechAnalyser(engine);
    void engine.load().catch(() => {
      // The engine exposes the failure through `cillaStatus`; speech falls back
      // to the browser engine if loading failed.
    });
  }, [attachSpeechAnalyser, transition]);

  const speak = useCallback(
    (text: string, append = false, final = true) => {
      // Speech output is independent of speech input. A browser without
      // SpeechRecognition (for example Firefox) may still play assistant
      // answers through the local Cilla engine or `speechSynthesis`.
      if (!text.trim()) return;
      // Shape assistant text for speech only. The displayed/stored message is
      // never mutated; code, URLs and Markdown are removed from this view.
      const spokenAnswer = toSpokenAnswer(text);
      if (!spokenAnswer) return;
      // Live call: speak the finalized answer with the local Cilla Mini engine.
      // The conversation text is passed through unchanged; synthesis is local.
      if (
        cillaModeRef.current &&
        cillaEngineRef.current &&
        cillaStatusRef.current !== 'error'
      ) {
        // Only the text handed to Cilla is formatted. The assistant message,
        // chat history and storage keep the original string.
        const tuning = getCillaTuning();
        const speechText = formatSpeechText(spokenAnswer, {
          final,
          pauseMode: tuning.pauseMode,
          conversational: tuning.conversational,
        });
        if (!speechText) return;
        recentSpokenRef.current = `${recentSpokenRef.current} ${speechText}`
          .trim()
          .slice(-RECENT_SPEECH_LIMIT);
        const wasSpeaking = speakingRef.current;
        if (!append) cancelSpeech();
        if (!continuousRef.current) stopRecognition();
        speakingRef.current = true;
        if (!append || !wasSpeaking) {
          bargeInReadyAtRef.current = performance.now() + BARGE_IN_GRACE_MS;
          bargeDetectorRef.current.reset();
          clearBargeCandidate(true);
          detectorRef.current.reset();
        }
        changeStatus('speaking');
        cillaEngineRef.current.speak(speechText, currentVoiceRef.current);
        // Android Chromium: keep the recogniser's capture exclusive. When the
        // browser has no recogniser at all, never open a second microphone
        // just to drive the output meter.
        if (supportedRef.current && !(continuousRef.current && deferMicRef.current)) {
          void ensureMic().then((ok) => {
            if (ok && speakingRef.current) startLevelLoop('speaking');
          });
        }
        return;
      }

      const UtteranceCtor = getUtteranceCtor();
      const synthesis = getSynthesis();
      if (!UtteranceCtor || !synthesis) {
        changeStatus('unsupported');
        return;
      }
      recentSpokenRef.current = `${recentSpokenRef.current} ${spokenAnswer}`
        .trim()
        .slice(-RECENT_SPEECH_LIMIT);
      const wasSpeaking = speakingRef.current;
      if (!append) cancelSpeech();
      if (!continuousRef.current) stopRecognition();

      // Some browsers never fire `onend` for speech synthesis. In a live call
      // that would leave the session stuck in `speaking` with a dead mic, so a
      // watchdog reopens the call after an estimated speaking duration.
      let watchdog: ReturnType<typeof setTimeout> | null = null;
      const clearWatchdog = () => {
        if (watchdog !== null) {
          clearTimeout(watchdog);
          watchdog = null;
        }
      };

      const utterance = new UtteranceCtor(spokenAnswer);
      utterance.lang = 'fa-IR';
      utterance.onboundary = () => setLevel(0.14);
      utterance.onend = () => {
        clearWatchdog();
        speakingRef.current = false;
        restoreListeningRef.current();
      };
      utterance.onerror = () => {
        clearWatchdog();
        speakingRef.current = false;
        if (continuousRef.current && !manualStopRef.current) {
          restoreListeningRef.current();
          return;
        }
        stopLevelLoop();
        cleanupMic();
        changeStatus('error');
      };

      speakingRef.current = true;
      // In a live call recognition stays open, so suppress TTS startup echo
      // before allowing barge-in. One-shot dictation stops recognition and
      // keeps the existing immediate barge-in behaviour.
      if (continuousRef.current && (!append || !wasSpeaking)) {
        bargeInReadyAtRef.current = performance.now() + BARGE_IN_GRACE_MS;
        detectorRef.current.reset();
        bargeDetectorRef.current.reset();
        clearBargeCandidate(true);
      }
      changeStatus('speaking');
      try {
        synthesis.speak(utterance);
      } catch {
        speakingRef.current = false;
        changeStatus('error');
        return;
      }
      if (continuousRef.current) {
        const duration = Math.min(14000, Math.max(3000, spokenAnswer.length * 120));
        watchdog = setTimeout(() => {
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
            restoreListeningRef.current();
          }
        }, duration);
      }
      if (supportedRef.current && !(continuousRef.current && deferMicRef.current)) {
        void ensureMic().then((ok) => {
          if (ok && speakingRef.current) startLevelLoop('speaking');
        });
      }
    },
    [cancelSpeech, changeStatus, cleanupMic, clearBargeCandidate, ensureMic, startLevelLoop, stopRecognition, stopLevelLoop],
  );

  const toggle = useCallback(() => {
    if (statusRef.current === 'listening' || statusRef.current === 'transcribing') {
      stop();
    } else if (statusRef.current === 'speaking') {
      interrupt();
    } else {
      void start();
    }
  }, [interrupt, start, stop]);

  // Tab visibility: stop the visual/meter loop while hidden, resume without
  // creating a second recognition session when the tab becomes visible again.
  useEffect(() => {
    const onVisibility = () => {
      if (typeof document === 'undefined') return;
      if (document.hidden) {
        stopLevelLoop();
        return;
      }
      if (!continuousRef.current || manualStopRef.current || speakingRef.current) return;
      if (deferMicRef.current) {
        // Mobile browsers often kill the recogniser while the page is hidden.
        if (!recognitionRef.current) {
          restartRecognition(0, 'visible');
        } else if (
          lastRecognitionEventAtRef.current > 0 &&
          performance.now() - lastRecognitionEventAtRef.current > 5000
        ) {
          stopRecognition();
          restartRecognition(0, 'visible-stale');
        }
        return;
      }
      void ensureMic().then((ok) => {
        if (!ok) {
          surfaceMicFailure();
          return;
        }
        if (!manualStopRef.current && !speakingRef.current) {
          if (recognitionRef.current) startLevelLoop('listening');
          else restartRecognition(0);
        }
      });
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [
    ensureMic,
    restartRecognition,
    startLevelLoop,
    stopLevelLoop,
    stopRecognition,
    surfaceMicFailure,
  ]);

  useEffect(
    () => () => {
      clearTimers();
      discardTurn();
      detectorRef.current.reset();
      const recognition = recognitionRef.current;
      recognitionRef.current = null;
      if (recognition) {
        recognition.onstart = null;
        recognition.onaudiostart = null;
        recognition.onresult = null;
        recognition.onerror = null;
        recognition.onend = null;
        recognition.onspeechstart = null;
        recognition.onspeechend = null;
        recognition.onaudioend = null;
        try {
          recognition.abort();
        } catch {
          // recogniser may already be idle
        }
      }
      stopLevelLoop();
      speakingRef.current = false;
      manualStopRef.current = true;
      callGenerationRef.current += 1;
      callStateRef.current = 'ended';
      try {
        getSynthesis()?.cancel();
      } catch {
        // ignore
      }
      detachSpeechAnalyser();
      cillaEngineRef.current?.dispose();
      cleanupMic();
    },
    [cleanupMic, clearTimers, detachSpeechAnalyser, discardTurn, stopLevelLoop],
  );

  return {
    status,
    partialTranscript,
    inputHint,
    level,
    micAnalyser,
    speechAnalyser,
    supported,
    recognitionStarted,
    error: recognitionError,
    start,
    stop,
    speak,
    cancelSpeech,
    toggle,
    resume,
    beginCall,
    prepareSpeech,
    cillaStatus,
    cillaProgress,
    setVoice,
    interrupt,
    callState,
    setCallState,
  };
}
