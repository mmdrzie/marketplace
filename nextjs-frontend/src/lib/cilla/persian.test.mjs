import { describe, expect, it } from 'vitest';
import { splitSentences } from './persian.js';

const count = (text) => text.split(/\s+/).filter(Boolean).length;

describe('Cilla sentence splitting', () => {
  it('keeps a long sentence whole instead of packing 40-token chunks', () => {
    const sentence = Array.from({ length: 120 }, (_, i) => `کلمه${i}`).join(' ');
    expect(splitSentences(sentence, count, 80, 8)).toEqual([sentence]);
  });

  it('splits a long sentence only at clause boundaries', () => {
    const first = Array.from({ length: 100 }, (_, i) => `کلمه${i}`).join(' ');
    const second = Array.from({ length: 30 }, (_, i) => `دیگر${i}`).join(' ');
    expect(splitSentences(`${first}، ${second}`, count, 80, 8)).toEqual([
      `${first}،`,
      second,
    ]);
  });
});
