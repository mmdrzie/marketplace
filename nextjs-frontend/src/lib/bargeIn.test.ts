import { describe, expect, it } from 'vitest';
import {
  containsWordSequence,
  echoOverlap,
  hasWordEvidence,
  isEchoLike,
  isExactEcho,
  normalizeForMatch,
  shouldConfirmBargeIn,
} from './bargeIn';

describe('bargeIn helpers', () => {
  it('normalises Persian letters, diacritics and punctuation', () => {
    expect(normalizeForMatch('كيفيتِ خوب، يَا')).toBe('کیفیت خوب یا');
  });

  it('rejects empty, punctuation-only and noise-only results', () => {
    expect(hasWordEvidence('')).toBe(false);
    expect(hasWordEvidence('  ...  ')).toBe(false);
    expect(hasWordEvidence('؟!')).toBe(false);
    expect(hasWordEvidence('آ')).toBe(false);
  });

  it('accepts a short real word', () => {
    expect(hasWordEvidence('بله')).toBe(true);
    expect(hasWordEvidence('stop')).toBe(true);
  });

  it('computes word overlap with the spoken text', () => {
    expect(echoOverlap('قیمت این آگهی', 'قیمت این آگهی چقدر است')).toBe(1);
    expect(echoOverlap('سلام دنیا', '')).toBe(0);
    expect(echoOverlap('', 'سلام')).toBe(0);
  });

  it('treats a long phrase from the assistant as echo', () => {
    expect(isEchoLike('این آگهی چقدر است', 'قیمت این آگهی چقدر است.')).toBe(true);
    expect(isEchoLike('قیمت این آگهی چقدر است', 'قیمت این آگهی چقدر است')).toBe(true);
  });

  it('does not treat a single short word as echo', () => {
    // A user may legitimately interrupt with one word.
    expect(isEchoLike('بله', 'بله.')).toBe(false);
    expect(isEchoLike('نه', 'نه، اینطور نیست')).toBe(false);
  });

  it('does not discard a legitimate phrase that merely overlaps the answer', () => {
    // Same topic words, but a genuinely new question.
    expect(isEchoLike('این آگهی چند', 'قیمت این آگهی چقدر است')).toBe(false);
    expect(isEchoLike('قیمت این آگهی', 'قیمت این آگهی چقدر است')).toBe(false);
  });

  it('detects a short exact replay only for words-only nomination', () => {
    expect(isExactEcho('قیمت این', 'قیمت این آگهی چقدر است')).toBe(true);
    expect(isExactEcho('بس کن', 'قیمت این آگهی چقدر است')).toBe(false);
    // A single word is never a phrase echo.
    expect(isExactEcho('قیمت', 'قیمت این آگهی')).toBe(false);
    // A short phrase that reorders the same words is a real question, not echo.
    expect(isExactEcho('قیمت چقدر', 'قیمت این آگهی چقدر است')).toBe(false);
    expect(isExactEcho('قیمت آگهی', 'قیمت این آگهی چقدر است')).toBe(false);
  });

  it('finds a contiguous word sequence for echo checks', () => {
    expect(containsWordSequence(['a', 'b', 'c', 'd'], ['b', 'c'])).toBe(true);
    expect(containsWordSequence(['a', 'b', 'c', 'd'], ['c', 'b'])).toBe(false);
    expect(containsWordSequence(['a'], ['a', 'b'])).toBe(false);
    expect(containsWordSequence(['a', 'b'], [])).toBe(false);
  });

  it('requires a live candidate, grace and word evidence to confirm', () => {
    const base = {
      transcript: 'بس کن',
      recentSpoken: 'قیمت این آگهی چقدر است.',
      candidateActive: true,
      now: 2000,
      readyAt: 1000,
    };
    expect(shouldConfirmBargeIn(base)).toBe(true);
    expect(shouldConfirmBargeIn({ ...base, candidateActive: false })).toBe(false);
    expect(shouldConfirmBargeIn({ ...base, now: 500 })).toBe(false);
    expect(shouldConfirmBargeIn({ ...base, transcript: '...' })).toBe(false);
    expect(
      shouldConfirmBargeIn({
        ...base,
        transcript: 'قیمت این آگهی چقدر است',
      }),
    ).toBe(false);
  });
});
