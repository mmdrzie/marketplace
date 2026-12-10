import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  CILLA_VOICE_STORAGE_KEY,
  DEFAULT_CILLA_VOICE,
  readCillaVoice,
  writeCillaVoice,
} from './cillaVoice';

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  window.localStorage.clear();
});

describe('Cilla voice preference', () => {
  it('defaults to voice1 and never selects parisa', () => {
    expect(DEFAULT_CILLA_VOICE).toBe('voice1');
    expect(readCillaVoice()).toBe('voice1');

    window.localStorage.setItem(CILLA_VOICE_STORAGE_KEY, 'parisa');
    expect(readCillaVoice()).toBe('voice1');
  });

  it('keeps the selectable voice2', () => {
    writeCillaVoice('voice2');
    expect(window.localStorage.getItem(CILLA_VOICE_STORAGE_KEY)).toBe('voice2');
    expect(readCillaVoice()).toBe('voice2');
  });

  it('normalises a disabled parisa write to voice1', () => {
    writeCillaVoice('parisa');
    expect(window.localStorage.getItem(CILLA_VOICE_STORAGE_KEY)).toBe('voice1');
  });
});
