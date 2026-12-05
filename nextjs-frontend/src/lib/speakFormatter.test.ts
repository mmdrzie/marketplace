import { describe, expect, it } from 'vitest';
import { normalizePersianConversational } from './persianConversational';
import { applyCillaPauses } from './cillaPauses';
import {
  formatSpeechText,
  normalizeFinalPunctuation,
} from './speakFormatter';

describe('normalizePersianConversational', () => {
  it.each([
    ['بدهیم', 'بدیم'],
    ['بدهید', 'بدید'],
    ['داده‌ایم', 'دادیم'],
    ['می‌خواهم', 'می‌خوام'],
    ['می‌خواهیم', 'می‌خوایم'],
    ['می‌توانید', 'می‌تونید'],
    ['می‌توانیم', 'می‌تونیم'],
    ['نمی‌توانم', 'نمی‌تونم'],
    ['نمی‌توانیم', 'نمی‌تونیم'],
    ['انجام دهیم', 'انجام بدیم'],
    ['انجام دهید', 'انجام بدید'],
    ['می‌باشد', 'هست'],
    ['خواهد شد', 'می‌شه'],
    ['خواهیم شد', 'می‌شیم'],
    ['شده است', 'شده'],
    ['می‌شویم', 'می‌شیم'],
    ['می‌شوند', 'می‌شن'],
    ['نمی‌شود', 'نمی‌شه'],
    ['زیرا', 'چون'],
    ['در صورتی که', 'اگه'],
    ['اجازه دهید', 'بذار'],
    ['به شما', 'بهتون'],
    ['آن را', 'اونو'],
    ['این را', 'اینو'],
    ['موضوع را', 'موضوع رو'],
    ['نتیجه را', 'نتیجه رو'],
    ['چه چیزی', 'چی'],
    ['چگونه', 'چطور'],
  ])('rewrites %s to %s', (formal, spoken) => {
    expect(normalizePersianConversational(formal)).toBe(spoken);
  });

  it('rewrites شوم only after a clear subjunctive trigger', () => {
    expect(normalizePersianConversational('می‌خواهم شوم')).toBe('می‌خوام شم');
    expect(normalizePersianConversational('می‌توانم شوم')).toBe('می‌تونم شم');
    expect(normalizePersianConversational('باید شوم')).toBe('باید شم');
    // The adjective «شوم» (ominous) is not a verb and must survive.
    expect(normalizePersianConversational('روز شوم')).toBe('روز شوم');
  });

  it('never applies broad است/را/ه replacements', () => {
    expect(normalizePersianConversational('این است.')).toBe('این است.');
    expect(normalizePersianConversational('کتاب را دیدم.')).toBe('کتاب را دیدم.');
    expect(normalizePersianConversational('خانه')).toBe('خانه');
  });

  it('handles برای and آیا conservatively', () => {
    // A bare «برای» is left alone; only the curated phrase contexts change.
    expect(normalizePersianConversational('برای خرید')).toBe('برای خرید');
    expect(normalizePersianConversational('برای شما')).toBe('واسه شما');
    expect(normalizePersianConversational('برای مثال')).toBe('مثلاً');
    // «آیا» is dropped only at the start of a real question.
    expect(normalizePersianConversational('آیا این درست است؟')).toBe(
      'این درست است؟',
    );
    expect(normalizePersianConversational('آیا این درست است.')).toBe(
      'آیا این درست است.',
    );
  });

  it('protects URLs, fenced code and inline code', () => {
    const text =
      'به `می‌توانم` و https://example.com/می‌باشد نگاه کن.\n```\nمی‌خواهم\n```';
    expect(normalizePersianConversational(text)).toBe(text);
  });

  it('does not rewrite a dictionary word inside a larger word', () => {
    expect(normalizePersianConversational('می‌باشدها')).toBe('می‌باشدها');
    expect(normalizePersianConversational('چگونه‌ها')).toBe('چگونه‌ها');
  });

  it('does not rewrite inside a mixed Latin/Persian identifier', () => {
    expect(normalizePersianConversational('APIمی‌باشد')).toBe('APIمی‌باشد');
  });

  it('does not carry a شوم trigger across a sentence boundary', () => {
    expect(normalizePersianConversational('می‌توانم. شوم')).toBe(
      'می‌تونم. شوم',
    );
  });
});

describe('applyCillaPauses', () => {
  it('adds a light comma only at safe phrase boundaries when asked', () => {
    expect(applyCillaPauses('گفتم که', { mode: 'light' })).toBe('گفتم، که');
    expect(applyCillaPauses('می‌خوام یه ماشین', { mode: 'light' })).toBe(
      'می‌خوام، یه ماشین',
    );
    expect(applyCillaPauses('می‌شیم', { mode: 'light' })).toBe('می‌شیم');
  });

  it('never splits progressive, modal or subjunctive verb phrases', () => {
    expect(applyCillaPauses('دارم می‌رم', { mode: 'light' })).toBe(
      'دارم می‌رم',
    );
    expect(applyCillaPauses('می‌خوام بگم', { mode: 'light' })).toBe(
      'می‌خوام بگم',
    );
    expect(applyCillaPauses('می‌تونم چک کنم', { mode: 'light' })).toBe(
      'می‌تونم چک کنم',
    );
    expect(
      applyCillaPauses('می‌خوایم انجام بدیم', { mode: 'light' }),
    ).toBe('می‌خوایم انجام بدیم');
  });

  it('supports off and strong modes for listening A/B', () => {
    expect(applyCillaPauses('گفتم که', { mode: 'off' })).toBe('گفتم که');
    expect(applyCillaPauses('گفتم که', { mode: 'strong' })).toBe(
      'گفتم.، که',
    );
  });

  it('never adds a pause before punctuation or at the end', () => {
    expect(applyCillaPauses('می‌تونم.')).toBe('می‌تونم.');
    expect(applyCillaPauses('می‌تونم، کمکت کنم')).toBe(
      'می‌تونم، کمکت کنم',
    );
    expect(applyCillaPauses('می‌تونم؟')).toBe('می‌تونم؟');
  });

  it('does not treat every word ending in م as a verb', () => {
    expect(applyCillaPauses('مردم کریم قدیم نیم روشن')).toBe(
      'مردم کریم قدیم نیم روشن',
    );
  });

  it('does not add anything after words ending in ه', () => {
    expect(applyCillaPauses('می‌شه کمک کرد')).toBe('می‌شه کمک کرد');
  });

  it('keeps a final question mark instead of flattening it', () => {
    const formatted = formatSpeechText('می‌توانم کمک کنم؟');
    expect(formatted).toBe('می‌تونم کمک کنم؟');
    expect(formatted).not.toContain('،؟');
  });

  it('does not touch protected code or URLs', () => {
    const text = '`می‌تونم کمکت کنم` و https://example.com/می‌تونم';
    expect(applyCillaPauses(text)).toBe(text);
  });

  it('does not split a mixed Latin/Persian identifier', () => {
    expect(applyCillaPauses('APIمی‌توانم کمک')).toBe('APIمی‌توانم کمک');
  });
});

describe('normalizeFinalPunctuation', () => {
  it('returns an empty string for empty or punctuation-only input', () => {
    expect(normalizeFinalPunctuation('')).toBe('');
    expect(normalizeFinalPunctuation('   ')).toBe('');
    expect(normalizeFinalPunctuation('؟')).toBe('');
    expect(normalizeFinalPunctuation('...')).toBe('');
  });

  it('adds exactly one final period when no terminal mark exists', () => {
    expect(normalizeFinalPunctuation('سلام')).toBe('سلام.');
    expect(normalizeFinalPunctuation('سلام.')).toBe('سلام.');
    expect(normalizeFinalPunctuation('سلام..')).toBe('سلام.');
    expect(normalizeFinalPunctuation('سلام،')).toBe('سلام.');
    expect(normalizeFinalPunctuation('سلام...')).toBe('سلام.');
    expect(normalizeFinalPunctuation('می‌تونم.،')).toBe('می‌تونم.');
  });

  it('preserves question and exclamation intonation', () => {
    expect(normalizeFinalPunctuation('سلام؟')).toBe('سلام؟');
    expect(normalizeFinalPunctuation('سلام!')).toBe('سلام!');
    expect(normalizeFinalPunctuation('سلام؟!')).toBe('سلام؟');
    expect(normalizeFinalPunctuation('سلام؟،')).toBe('سلام؟');
  });
});

describe('formatSpeechText', () => {
  it('runs normalization, pauses and final punctuation in order', () => {
    expect(formatSpeechText('می‌توانم به شما کمک کنم.')).toBe(
      'می‌تونم بهتون کمک کنم.',
    );
  });

  it('speaks Latin model codes instead of letting Cilla drop them', () => {
    expect(formatSpeechText('هایما S5')).toBe('هایما اس 5.');
    expect(formatSpeechText('SUV و MVM X5')).toBe(
      'اس یو وی و امویام ایکس 5.',
    );
    expect(formatSpeechText('هایما S5‌ای')).toBe('هایما اس 5.');
  });

  it('omits the final period for streaming pieces', () => {
    expect(
      formatSpeechText('می‌توانم به شما کمک کنم', { final: false }),
    ).toBe('می‌تونم بهتون کمک کنم');
  });

  it('preserves a question at the end of a streamed answer', () => {
    const first = formatSpeechText('می‌توانم کمکت کنم', { final: false });
    const last = formatSpeechText('سوال دیگری داری؟', { final: true });

    expect(first.endsWith('.')).toBe(false);
    expect(last.endsWith('؟')).toBe(true);
    const complete = `${first} ${last}`;
    expect(complete.endsWith('؟')).toBe(true);
    expect(complete).not.toContain('،؟');
  });

  it('can disable the extra colloquial rewrite and pauses for A/B', () => {
    expect(
      formatSpeechText('می‌خواهم کمکت کنم؟', {
        final: true,
        pauseMode: 'off',
        conversational: false,
      }),
    ).toBe('می‌خواهم کمکت کنم؟');
  });

  it('is idempotent', () => {
    const once = formatSpeechText('می‌توانم به شما کمک کنم.');
    const twice = formatSpeechText(once);
    expect(twice).toBe(once);
  });

  it('returns no punctuation for empty input', () => {
    expect(formatSpeechText('')).toBe('');
    expect(formatSpeechText('   ')).toBe('');
    expect(formatSpeechText('', { final: false })).toBe('');
  });

  it('preserves the original message', () => {
    const original = 'می‌توانم به شما کمک کنم.';
    formatSpeechText(original);
    expect(original).toBe('می‌توانم به شما کمک کنم.');
  });
});
