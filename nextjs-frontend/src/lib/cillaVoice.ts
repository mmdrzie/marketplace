'use client';

/** Client-side voice preference for the local Cilla Mini TTS engine. */

export const CILLA_VOICES = ['parisa', 'voice1', 'voice2'] as const;
export type CillaVoiceId = (typeof CILLA_VOICES)[number];

/** Neutral labels only — no invented gender/personality descriptions. */
export const CILLA_VOICE_LABELS: Record<CillaVoiceId, string> = {
  parisa: 'پریسا',
  voice1: 'صدای ۲',
  voice2: 'صدای ۳',
};

export const CILLA_VOICE_STORAGE_KEY = 'td-ai-assistant:voice';
export const DEFAULT_CILLA_VOICE: CillaVoiceId = 'parisa';

export function isCillaVoiceId(value: unknown): value is CillaVoiceId {
  return typeof value === 'string' && (CILLA_VOICES as readonly string[]).includes(value);
}

export function readCillaVoice(): CillaVoiceId {
  if (typeof window === 'undefined') return DEFAULT_CILLA_VOICE;
  try {
    const stored = window.localStorage.getItem(CILLA_VOICE_STORAGE_KEY);
    return isCillaVoiceId(stored) ? stored : DEFAULT_CILLA_VOICE;
  } catch {
    return DEFAULT_CILLA_VOICE;
  }
}

export function writeCillaVoice(voice: CillaVoiceId): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CILLA_VOICE_STORAGE_KEY, voice);
  } catch {
    // Storage unavailable — the in-memory selection still applies.
  }
}
