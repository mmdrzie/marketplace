import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CILLA_TUNING,
  resolveCillaTuning,
} from './cillaTuning';

describe('resolveCillaTuning', () => {
  it('returns the natural defaults without an override', () => {
    expect(resolveCillaTuning(undefined)).toEqual(DEFAULT_CILLA_TUNING);
  });

  it('merges a valid developer override', () => {
    expect(
      resolveCillaTuning({
        temperature: 0.45,
        seed: 1234,
        sentencePauseMs: 260,
        clausePauseMs: 90,
        pauseMode: 'off',
        conversational: false,
        rate: 0.98,
      }),
    ).toEqual({
      temperature: 0.45,
      seed: 1234,
      sentencePauseMs: 260,
      clausePauseMs: 90,
      startMuteMs: 20,
      startFadeMs: 10,
      pauseMode: 'off',
      conversational: false,
      rate: 0.98,
    });
  });

  it('clamps unsafe values and falls back for invalid ones', () => {
    const resolved = resolveCillaTuning({
      temperature: 4,
      seed: -1,
      sentencePauseMs: -20,
      clausePauseMs: 999,
      startMuteMs: -5,
      startFadeMs: 999,
      pauseMode: 'invalid' as never,
      rate: 2,
    });

    expect(resolved.temperature).toBe(0.9);
    expect(resolved.seed).toBeNull();
    expect(resolved.sentencePauseMs).toBe(0);
    expect(resolved.clausePauseMs).toBe(300);
    expect(resolved.startMuteMs).toBe(0);
    expect(resolved.startFadeMs).toBe(50);
    expect(resolved.pauseMode).toBe('off');
    expect(resolved.rate).toBe(1.1);
  });

  it('keeps the default conversational rewrite when unset', () => {
    expect(resolveCillaTuning({ temperature: 0.4 }).conversational).toBe(true);
    expect(resolveCillaTuning({ temperature: 0.4 }).seed).toBeNull();
  });
});
