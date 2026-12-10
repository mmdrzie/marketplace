import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_VOICE_INPUT_ENGINE,
  VOICE_INPUT_ENGINE_STORAGE_KEY,
  isVoiceInputEngine,
  readVoiceInputEngine,
  writeVoiceInputEngine,
} from './voiceEngine';

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  window.localStorage.clear();
});

describe('voice input engine preference', () => {
  it('defaults to the auto path', () => {
    expect(DEFAULT_VOICE_INPUT_ENGINE).toBe('auto');
    expect(readVoiceInputEngine()).toBe('auto');
  });

  it('persists and restores a valid engine', () => {
    writeVoiceInputEngine('browser');
    expect(window.localStorage.getItem(VOICE_INPUT_ENGINE_STORAGE_KEY)).toBe(
      'browser',
    );
    expect(readVoiceInputEngine()).toBe('browser');
  });

  it('ignores unknown stored values', () => {
    window.localStorage.setItem(VOICE_INPUT_ENGINE_STORAGE_KEY, 'whisper');
    expect(readVoiceInputEngine()).toBe('auto');
    expect(isVoiceInputEngine('whisper')).toBe(false);
    expect(isVoiceInputEngine('auto')).toBe(true);
  });
});
