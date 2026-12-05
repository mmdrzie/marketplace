import { describe, expect, it } from 'vitest';
import { nextStableSentenceEnd, speechTail } from './assistantSpeech';

describe('incremental sentence boundaries', () => {
  it('does not speak incomplete streaming text', () => {
    expect(nextStableSentenceEnd('سلام، چطور', 0)).toBeNull();
    expect(nextStableSentenceEnd('قیمت ۳.۱۴ تومان', 0)).toBeNull(); // decimal, not a sentence
    expect(nextStableSentenceEnd('دکتر.', 0)).toBeNull(); // too short
  });

  it('detects a stable Persian sentence followed by whitespace', () => {
    const text = 'سلام، چطور میتونم کمکت کنم؟ این قسمت بعدی است.';
    expect(nextStableSentenceEnd(text, 0)).toBe('سلام، چطور میتونم کمکت کنم؟'.length);
  });

  it('accepts a trailing terminator only for finalized text', () => {
    const text = 'پاسخ کامل شد.';
    expect(nextStableSentenceEnd(text, 0)).toBeNull();
    expect(nextStableSentenceEnd(text, 0, true)).toBe(text.length);
  });

  it('defers a terminator followed only by whitespace until finalization', () => {
    const text = 'پاسخ کامل شد. ';
    expect(nextStableSentenceEnd(text, 0)).toBeNull();
    expect(nextStableSentenceEnd(text, 0, true)).toBe('پاسخ کامل شد.'.length);
  });

  it('preserves order when scanning from an offset', () => {
    const first = 'جمله اول کامل شد. ';
    const second = 'جمله دوم کامل شد.';
    const text = first + second;
    const end = nextStableSentenceEnd(text, 0);
    expect(end).not.toBeNull();
    expect(nextStableSentenceEnd(text, end as number)).toBeNull();
    expect(nextStableSentenceEnd(text, end as number, true)).toBe(text.length);
    expect(speechTail(text, end as number)).toBe('جمله دوم کامل شد.');
  });
});
