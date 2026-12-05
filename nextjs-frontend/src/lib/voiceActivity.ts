'use client';

/**
 * Lightweight, dependency-free voice activity detection.
 *
 * The detector consumes the same normalised RMS level (0..1) that drives the
 * microphone meter. It is intentionally pure and clock-injected so the turn
 * boundaries can be unit tested without real audio or timers.
 *
 * A turn starts only after the level stays above `speechThreshold` for
 * `onsetMs`, and ends only after `silenceMs` of continuous silence. Bursts
 * shorter than `minSpeechMs` are reported as `accepted: false` so the caller
 * can discard coughs and clicks without submitting an empty turn.
 */

export interface VoiceActivityConfig {
  /** Normalised RMS level (0..1) treated as speech. */
  speechThreshold?: number;
  /** Sustained level above the threshold required to start a turn. */
  onsetMs?: number;
  /** Continuous silence required to end a turn. */
  silenceMs?: number;
  /** Shortest burst that still counts as a real utterance. */
  minSpeechMs?: number;
}

export interface ResolvedVoiceActivityConfig {
  speechThreshold: number;
  onsetMs: number;
  silenceMs: number;
  minSpeechMs: number;
}

export const DEFAULT_VOICE_ACTIVITY: ResolvedVoiceActivityConfig = {
  // ~0.025 raw RMS: above the noise floor with noiseSuppression enabled,
  // below normal conversational speech.
  speechThreshold: 0.05,
  onsetMs: 80,
  silenceMs: 900,
  minSpeechMs: 250,
};

export type VoiceActivityEvent =
  | { type: 'speech_start'; at: number }
  | { type: 'speech_end'; at: number; durationMs: number; accepted: boolean };

export interface VoiceActivityDetector {
  /** Feed one level sample; returns a boundary event when one is crossed. */
  update(level: number, now: number): VoiceActivityEvent | null;
  isSpeaking(): boolean;
  /** Current normalised speech threshold (for diagnostics). */
  threshold(): number;
  /** Merge new tuning without discarding the current state. */
  configure(config?: VoiceActivityConfig): void;
  /** Forget the current utterance (used when playback or the call starts). */
  reset(): void;
}

export function createVoiceActivityDetector(
  config?: VoiceActivityConfig,
): VoiceActivityDetector {
  const resolved: ResolvedVoiceActivityConfig = { ...DEFAULT_VOICE_ACTIVITY };
  let speaking = false;
  // NaN (not 0) is the "no onset pending" sentinel: an injected clock may
  // legitimately start at 0 in tests and at performance.now() in the browser.
  let aboveSince = Number.NaN;
  let speechStartedAt = 0;
  let lastVoiceAt = 0;

  const configure = (next?: VoiceActivityConfig): void => {
    if (!next) return;
    if (next.speechThreshold !== undefined) {
      resolved.speechThreshold = Math.max(0, Math.min(1, next.speechThreshold));
    }
    if (next.onsetMs !== undefined) resolved.onsetMs = Math.max(0, next.onsetMs);
    if (next.silenceMs !== undefined) resolved.silenceMs = Math.max(0, next.silenceMs);
    if (next.minSpeechMs !== undefined) {
      resolved.minSpeechMs = Math.max(0, next.minSpeechMs);
    }
  };

  configure(config);

  const reset = (): void => {
    speaking = false;
    aboveSince = Number.NaN;
    speechStartedAt = 0;
    lastVoiceAt = 0;
  };

  const update = (level: number, now: number): VoiceActivityEvent | null => {
    const loud = Number.isFinite(level) && level >= resolved.speechThreshold;

    if (!speaking) {
      if (!loud) {
        aboveSince = Number.NaN;
        return null;
      }
      if (Number.isNaN(aboveSince)) aboveSince = now;
      if (now - aboveSince < resolved.onsetMs) return null;
      speaking = true;
      speechStartedAt = aboveSince;
      lastVoiceAt = now;
      return { type: 'speech_start', at: now };
    }

    if (loud) {
      lastVoiceAt = now;
      return null;
    }

    if (now - lastVoiceAt < resolved.silenceMs) return null;

    speaking = false;
    aboveSince = Number.NaN;
    const durationMs = Math.max(0, lastVoiceAt - speechStartedAt);
    return {
      type: 'speech_end',
      at: now,
      durationMs,
      accepted: durationMs >= resolved.minSpeechMs,
    };
  };

  return {
    update,
    isSpeaking: () => speaking,
    threshold: () => resolved.speechThreshold,
    configure,
    reset,
  };
}
