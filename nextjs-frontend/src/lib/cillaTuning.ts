'use client';

import type { CillaPauseMode } from './cillaPauses';

export type { CillaPauseMode };

/**
 * Dev-only tuning for the local Cilla Mini voice.
 *
 * Production always uses `DEFAULT_CILLA_TUNING`. During development the values
 * can be changed live from the browser console without a rebuild:
 *
 *   window.__cillaTuning = {
 *     temperature: 0.4,
 *     seed: 1234,
 *     sentencePauseMs: 240,
 *     clausePauseMs: 90,
 *     startMuteMs: 20,
 *     startFadeMs: 10,
 *     pauseMode: 'off',
 *     conversational: false,
 *     rate: 0.98,
 *   };
 *
 * The engine reads the object on every sentence, so the next spoken sentence
 * uses the new values. This is never available in a production build.
 */

export interface CillaTuning {
  /** Sampling temperature. The model default is 0.3. */
  temperature: number;
  /** Fixed noise seed; null lets the runtime use its own default. */
  seed: number | null;
  /** Silence after a full sentence. */
  sentencePauseMs: number;
  /** Silence after a clause that Cilla splits inside a sentence. */
  clausePauseMs: number;
  /** Leading audio removed from each generated sentence. */
  startMuteMs: number;
  /** Fade-in after the leading mute, avoiding a click. */
  startFadeMs: number;
  /** Injected comma strength after curated conversational verbs. */
  pauseMode: CillaPauseMode;
  /** Apply the extra colloquial rewrite before TTS. */
  conversational: boolean;
  /**
   * Playback rate. 1 is the model's natural speed; slightly below 1 makes the
   * delivery slower (and lowers pitch, because Web Audio resamples).
   */
  rate: number;
}

export const DEFAULT_CILLA_TUNING: Readonly<CillaTuning> = {
  temperature: 0.3,
  seed: null,
  sentencePauseMs: 220,
  clausePauseMs: 80,
  startMuteMs: 20,
  startFadeMs: 10,
  pauseMode: 'off',
  conversational: true,
  rate: 1,
};

declare global {
  interface Window {
    __cillaTuning?: Partial<CillaTuning>;
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function finiteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/** Merge and clamp a developer override; invalid values fall back to defaults. */
export function resolveCillaTuning(
  override: Partial<CillaTuning> | undefined,
): CillaTuning {
  if (!override) return { ...DEFAULT_CILLA_TUNING };

  const temperature = finiteNumber(override.temperature);
  const sentencePauseMs = finiteNumber(override.sentencePauseMs);
  const clausePauseMs = finiteNumber(override.clausePauseMs);
  const startMuteMs = finiteNumber(override.startMuteMs);
  const startFadeMs = finiteNumber(override.startFadeMs);
  const rate = finiteNumber(override.rate);
  const seed =
    typeof override.seed === 'number' &&
    Number.isSafeInteger(override.seed) &&
    override.seed >= 0
      ? override.seed
      : null;

  return {
    temperature:
      temperature === null
        ? DEFAULT_CILLA_TUNING.temperature
        : clamp(temperature, 0.1, 0.9),
    seed,
    sentencePauseMs:
      sentencePauseMs === null
        ? DEFAULT_CILLA_TUNING.sentencePauseMs
        : clamp(sentencePauseMs, 0, 600),
    clausePauseMs:
      clausePauseMs === null
        ? DEFAULT_CILLA_TUNING.clausePauseMs
        : clamp(clausePauseMs, 0, 300),
    startMuteMs:
      startMuteMs === null
        ? DEFAULT_CILLA_TUNING.startMuteMs
        : clamp(startMuteMs, 0, 100),
    startFadeMs:
      startFadeMs === null
        ? DEFAULT_CILLA_TUNING.startFadeMs
        : clamp(startFadeMs, 0, 50),
    pauseMode:
      override.pauseMode === 'light' || override.pauseMode === 'strong'
        ? override.pauseMode
        : 'off',
    conversational:
      typeof override.conversational === 'boolean'
        ? override.conversational
        : DEFAULT_CILLA_TUNING.conversational,
    rate: rate === null ? DEFAULT_CILLA_TUNING.rate : clamp(rate, 0.9, 1.1),
  };
}

/** Current tuning. The console override is honoured only in development. */
export function getCillaTuning(): CillaTuning {
  if (process.env.NODE_ENV !== 'development') {
    return { ...DEFAULT_CILLA_TUNING };
  }
  if (typeof window === 'undefined') return { ...DEFAULT_CILLA_TUNING };
  return resolveCillaTuning(window.__cillaTuning);
}
