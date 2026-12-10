'use client';

/**
 * Which speech-recognition path the assistant should prefer.
 *
 * - `auto` (default): browser Web Speech when it is usable, the free Vosk
 *   server loop otherwise. This is the best cross-browser default.
 * - `server`: always use the Vosk hands-free loop.
 * - `browser`: Web Speech only (needed for the continuous live call).
 */
export const VOICE_INPUT_ENGINES = ['server', 'auto', 'browser'] as const;
export type VoiceInputEngine = (typeof VOICE_INPUT_ENGINES)[number];

export const VOICE_INPUT_ENGINE_STORAGE_KEY = 'td-ai-assistant:voice-engine';
export const DEFAULT_VOICE_INPUT_ENGINE: VoiceInputEngine = 'auto';

export const VOICE_INPUT_ENGINE_LABELS: Record<VoiceInputEngine, string> = {
  server: 'سرور',
  auto: 'خودکار',
  browser: 'مرورگر',
};

export const VOICE_INPUT_ENGINE_TITLES: Record<VoiceInputEngine, string> = {
  server: 'مکالمه پیوسته روی همه مرورگرها',
  auto: 'مرورگر در صورت پشتیبانی، در غیر این صورت سرور',
  browser: 'Web Speech — مکالمه زنده (Chrome/Safari)',
};

export function isVoiceInputEngine(value: unknown): value is VoiceInputEngine {
  return (
    typeof value === 'string' &&
    (VOICE_INPUT_ENGINES as readonly string[]).includes(value)
  );
}

export function readVoiceInputEngine(): VoiceInputEngine {
  if (typeof window === 'undefined') return DEFAULT_VOICE_INPUT_ENGINE;
  try {
    const stored = window.localStorage.getItem(VOICE_INPUT_ENGINE_STORAGE_KEY);
    return isVoiceInputEngine(stored) ? stored : DEFAULT_VOICE_INPUT_ENGINE;
  } catch {
    return DEFAULT_VOICE_INPUT_ENGINE;
  }
}

export function writeVoiceInputEngine(engine: VoiceInputEngine): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(VOICE_INPUT_ENGINE_STORAGE_KEY, engine);
  } catch {
    // Storage unavailable — the in-memory selection still applies.
  }
}
