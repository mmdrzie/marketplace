import { describe, expect, it } from 'vitest';
import { findSpeechBoundary, speechChunk } from './speechChunker';

describe('findSpeechBoundary', () => {
  it('finds a sentence that is followed by more text', () => {
    const text = 'سلام دنیا. بعد';
    const boundary = findSpeechBoundary(text, 0);
    expect(boundary).toEqual({ end: 10, provisional: false });
    expect(speechChunk(text, 0, boundary!)).toBe('سلام دنیا.');
  });

  it('marks a sentence at the end of the received text as provisional', () => {
    expect(findSpeechBoundary('سلام دنیا.', 0)).toEqual({ end: 10, provisional: true });
    expect(findSpeechBoundary('سلام دنیا.', 0, { allowTrailing: true })).toEqual({
      end: 10,
      provisional: true,
    });
  });

  it('never splits decimals, abbreviations or URLs', () => {
    const decimal = findSpeechBoundary('قیمت ۳.۱۴ دلار است. ', 0);
    expect(decimal).not.toBeNull();
    expect(speechChunk('قیمت ۳.۱۴ دلار است. ', 0, decimal!)).toBe('قیمت ۳.۱۴ دلار است.');
    expect(decimal!.end).toBeGreaterThan(8);

    expect(findSpeechBoundary('دکتر. احمد آمد', 0)).toBeNull();
    expect(findSpeechBoundary('به https://example.com/a.b مراجعه کن', 0)).toBeNull();
  });

  it('never splits inside a Markdown link or inline code', () => {
    const link = findSpeechBoundary('[لینک](https://a.b/c). ', 0);
    expect(link).not.toBeNull();
    expect(link!.provisional).toBe(true);

    expect(findSpeechBoundary('کد `a.b` را اجرا کن', 0)).toBeNull();
  });

  it('treats a paragraph newline as a boundary', () => {
    const text = 'خط اول\nخط دوم';
    const boundary = findSpeechBoundary(text, 0);
    expect(boundary).toEqual({ end: 7, provisional: false });
    expect(speechChunk(text, 0, boundary!)).toBe('خط اول');
  });

  it('applies a clause fallback only when a sentence grows too long', () => {
    const long = 'کلمه '.repeat(60);
    const boundary = findSpeechBoundary(long, 0);
    expect(boundary).not.toBeNull();
    expect(boundary!.end).toBeGreaterThan(100);
    expect(boundary!.end).toBeLessThanOrEqual(long.length);
    // Short text with a comma is not cut early.
    expect(findSpeechBoundary('سلام، دنیا', 0)).toBeNull();
  });

  it('can require a real clause for the very first chunk', () => {
    const words = 'کلمه '.repeat(30);
    expect(findSpeechBoundary(words, 0, { maxChars: 90, requireClause: true })).toBeNull();
    const withClause = `${'کلمه '.repeat(10)}، ${'کلمه '.repeat(20)}`;
    const boundary = findSpeechBoundary(withClause, 0, {
      maxChars: 90,
      requireClause: true,
    });
    expect(boundary).not.toBeNull();
    expect(speechChunk(withClause, 0, boundary!)).toMatch(/،$/u);
  });

  it('ignores boundaries before the requested offset', () => {
    const text = 'اول. دوم. سوم';
    const first = findSpeechBoundary(text, 0);
    expect(first).toEqual({ end: 9, provisional: false });
    const second = findSpeechBoundary(text, first!.end);
    expect(second).toBeNull();
  });
});
