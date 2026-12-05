import { describe, it, expect } from 'vitest';
import {
  normalizePersianText,
  createPersianStreamNormalizer,
} from '../../src/domain/ai/persianQuality.js';

describe('normalizePersianText — characters', () => {
  it('converts Arabic Yeh and Kaf to Persian forms', () => {
    expect(normalizePersianText('كتاب من')).toBe('کتاب من');
    expect(normalizePersianText('علي')).toBe('علی');
    expect(normalizePersianText('مى رود')).toBe('می‌رود');
  });

  it('leaves English characters and technical identifiers intact', () => {
    const input = 'API و LLM و XAUUSD و BTC و FVG و HTTP و JSON';
    expect(normalizePersianText(input)).toBe(input);
  });

  it('strips unexpected CJK/Cyrillic fragments but protects code', () => {
    expect(normalizePersianText('بهتر能找到 بشه')).toBe('بهتر بشه');
    expect(normalizePersianText('کد `能找到` را اجرا کن')).toBe(
      'کد `能找到` را اجرا کن',
    );
  });
});

describe('normalizePersianText — half spaces', () => {
  it('joins می/نمی with the following verb', () => {
    expect(normalizePersianText('می رود')).toBe('می‌رود');
    expect(normalizePersianText('نمی شود')).toBe('نمی‌شود');
    expect(normalizePersianText('API می رود')).toBe('API می‌رود');
  });

  it('joins common plural suffixes', () => {
    expect(normalizePersianText('کتاب ها')).toBe('کتاب‌ها');
    expect(normalizePersianText('برنامه های جدید')).toBe('برنامه‌های جدید');
    expect(normalizePersianText('این ها')).toBe('این‌ها');
    expect(normalizePersianText('آن ها')).toBe('آن‌ها');
  });

  it('does not blindly join every ordinary space', () => {
    expect(normalizePersianText('خانه ای')).toBe('خانه ای');
    expect(normalizePersianText('و ها')).toBe('و ها');
    expect(normalizePersianText('می API')).toBe('می API');
    expect(normalizePersianText('می\nرود')).toBe('می\nرود');
  });
});

describe('normalizePersianText — compound half spaces', () => {
  it('fixes two-word compounds', () => {
    expect(normalizePersianText('شهر خاصی مد نظرته')).toBe(
      'شهر خاصی مدنظرته',
    );
    expect(normalizePersianText('یه ماشین دست دومش')).toBe(
      'یه ماشین دستدومش',
    );
    expect(normalizePersianText('برند دیگه ای')).toBe('برند دیگهای');
    expect(normalizePersianText('خونه ای')).toBe('خونهای');
    expect(normalizePersianText('هیچ کدام')).toBe('هیچکدام');
    expect(normalizePersianText('هیچ وقت')).toBe('هیچوقت');
    expect(normalizePersianText('خوش آمدید')).toBe('خوشآمدید');
    expect(normalizePersianText('نیم فاصله')).toBe('نیمفاصله');
    expect(normalizePersianText('قیمت هاش')).toBe('قیمت\u200cهاش');
    expect(normalizePersianText('ماشین هاش')).toBe('ماشین\u200cهاش');
  });

  it('fixes glued compounds without touching normal words', () => {
    expect(normalizePersianText('مدنظرته')).toBe('مدنظرته');
    expect(normalizePersianText('دستدومش')).toBe('دستدومش');
    expect(normalizePersianText('دیگهای')).toBe('دیگهای');
    expect(normalizePersianText('خونهای')).toBe('خونهای');
    expect(normalizePersianText('آنها')).toBe('آن\u200cها');
    expect(normalizePersianText('تنها')).toBe('تنها');
  });

  it('fixes glued plural stems', () => {
    expect(normalizePersianText('ماشینها')).toBe('ماشین\u200cها');
    expect(normalizePersianText('ماشینهای تمیز')).toBe(
      'ماشین\u200cهای تمیز',
    );
    expect(normalizePersianText('گزینههاست')).toBe('گزینه\u200cهاست');
    expect(normalizePersianText('قیمتها و آگهیها')).toBe(
      'قیمت\u200cها و آگهی\u200cها',
    );
    expect(normalizePersianText('ماشین ها')).toBe('ماشین\u200cها');
    expect(normalizePersianText('خانهها و برنامهها')).toBe(
      'خانه\u200cها و برنامه\u200cها',
    );
    expect(normalizePersianText('دقیقهها')).toBe('دقیقه\u200cها');
  });

  it('does not turn non-plural «ها» words into plurals', () => {
    expect(normalizePersianText('تنها')).toBe('تنها');
    expect(normalizePersianText('بها')).toBe('بها');
    expect(normalizePersianText('رها')).toBe('رها');
  });

  it('is idempotent', () => {
    const once = normalizePersianText(
      'مد نظرته و ماشینها و دیگه ای و دستدومش',
    );
    expect(normalizePersianText(once)).toBe(once);
  });
});

describe('normalizePersianText — whitespace and punctuation', () => {
  it('collapses repeated spaces and tightens punctuation spacing', () => {
    expect(normalizePersianText('سلام    دنیا')).toBe('سلام دنیا');
    expect(normalizePersianText('سلام ، دنیا')).toBe('سلام، دنیا');
    expect(normalizePersianText('سلام.دنیا')).toBe('سلام. دنیا');
    expect(normalizePersianText('سلام !!!')).toBe('سلام!');
  });

  it('normalizes Persian comma, semicolon and question mark', () => {
    expect(normalizePersianText('چرا? خوب, ادامه')).toBe('چرا؟ خوب، ادامه');
    expect(normalizePersianText('چرا ???')).toBe('چرا؟');
    expect(normalizePersianText('اول; دوم')).toBe('اول؛ دوم');
  });

  it('collapses excessive ellipses', () => {
    expect(normalizePersianText('صبر کن....')).toBe('صبر کن…');
  });

  it('keeps paragraph structure and removes extra blank lines', () => {
    expect(normalizePersianText('خط اول\n\n\nخط دوم')).toBe('خط اول\n\nخط دوم');
  });
});

describe('normalizePersianText — protected technical content', () => {
  it('preserves URLs and email addresses', () => {
    const url = 'به https://example.com/a?b=1&c=2 مراجعه کن';
    expect(normalizePersianText(url)).toBe(url);
    const email = 'ایمیل test.user+tag@example.com را بفرست';
    expect(normalizePersianText(email)).toBe(email);
  });

  it('preserves Markdown links', () => {
    const link = '[لینک](https://example.com/a-b?x=1)';
    expect(normalizePersianText(link)).toBe(link);
  });

  it('preserves inline code and fenced code blocks', () => {
    const inline = 'کد `npm run dev` را اجرا کن';
    expect(normalizePersianText(inline)).toBe(inline);

    const fenced = 'متن\n```\nكتاب  می  رود\n```\nپایان';
    expect(normalizePersianText(fenced)).toBe(fenced);
  });

  it('preserves financial values, percentages and product identifiers', () => {
    const input = 'قیمت 1,250,000 تومان و 12.5% رشد؛ شناسه P-207 و XAUUSD و v1.2.3';
    expect(normalizePersianText(input)).toBe(input);
    expect(normalizePersianText('قیمت ۱۲٬۵۰۰٬۰۰۰ تومان')).toBe('قیمت ۱۲٬۵۰۰٬۰۰۰ تومان');
  });

  it('keeps English technical terminology in mixed text', () => {
    const input = 'ابزار API, LLM و JSON برای HTTP';
    expect(normalizePersianText(input)).toBe(input);
  });
});

describe('normalizePersianText — safety and idempotency', () => {
  it('handles empty and non-string input safely', () => {
    expect(normalizePersianText('')).toBe('');
    expect(normalizePersianText(null)).toBe('');
    expect(normalizePersianText(undefined)).toBe('');
    expect(normalizePersianText(123)).toBe('');
    expect(normalizePersianText({})).toBe('');
  });

  it('leaves English-only responses byte-for-byte unchanged', () => {
    const input = 'Hello, world!  This is an API response.';
    expect(normalizePersianText(input)).toBe(input);
  });

  it('is idempotent', () => {
    const inputs = [
      'كتاب ها مي رود',
      'سلام    دنیا',
      'چرا? خوب, ادامه',
      'قیمت 1,250,000 تومان',
      'به https://example.com/a?b=1 مراجعه کن',
      'کد `npm run dev` را اجرا کن',
      'خط اول\n\n\nخط دوم',
      'Hello, world!',
    ];
    for (const input of inputs) {
      const once = normalizePersianText(input);
      expect(normalizePersianText(once)).toBe(once);
    }
  });
});

describe('normalizePersianText — configuration', () => {
  it('can disable half-space normalization', () => {
    expect(normalizePersianText('می رود', { normalizeHalfSpaces: false })).toBe('می رود');
  });

  it('can disable character normalization', () => {
    expect(normalizePersianText('كتاب', { normalizeCharacters: false })).toBe('كتاب');
  });

  it('can disable punctuation normalization without touching Latin punctuation', () => {
    expect(normalizePersianText('سلام,دنیا', { normalizePunctuation: false })).toBe('سلام,دنیا');
  });

  it('can normalize Arabic-Indic digits to Persian digits', () => {
    expect(normalizePersianText('عدد ١٢٣', { normalizeDigits: true })).toBe('عدد ۱۲۳');
    expect(normalizePersianText('عدد ١٢٣')).toBe('عدد ١٢٣');
  });
});

function runStream(input: string, chunkSize: number): string {
  const normalizer = createPersianStreamNormalizer();
  let output = '';
  for (let i = 0; i < input.length; i += chunkSize) {
    output += normalizer.push(input.slice(i, i + chunkSize));
  }
  output += normalizer.flush();
  // AssistantService trims only the final answer, never a tool-round separator.
  return output.replace(/\s+$/u, '');
}

describe('createPersianStreamNormalizer', () => {
  it('emits the same text as the full normalizer for every chunk split', () => {
    const inputs = [
      'می رود!',
      'سلام. دنیا',
      'کتاب ها و برنامه های جدید',
      'سلام    دنیا',
      'به https://example.com/a?b=1 مراجعه کن',
      'کد `npm run dev` را اجرا کن',
      'خط اول\n\nخط دوم',
      'متن\n```\nكتاب  می  رود\n```\nپایان',
      'Hello, world!',
      'سلام دنیا\n',
      'سلام دنیا   ',
      '\n\nسلام دنیا',
      'سلام. \n\nدنیا!\n\n',
    ];
    for (const input of inputs) {
      const expected = normalizePersianText(input);
      for (const size of [1, 2, 3, 5, 11, 64]) {
        expect(runStream(input, size)).toBe(expected);
      }
    }
  });

  it('does not emit an incomplete sentence before a boundary', () => {
    const normalizer = createPersianStreamNormalizer();
    expect(normalizer.push('سلام دنیا')).toBe('');
    expect(normalizer.flush()).toBe('سلام دنیا');
  });

  it('emits a complete sentence at the end of a chunk immediately', () => {
    const normalizer = createPersianStreamNormalizer();
    // No wait for the next chunk: the sentence is speakable right away.
    expect(normalizer.push('سلام. ')).toBe('سلام.');
    // Its separator is carried to the next chunk, so spacing stays exact.
    expect(normalizer.push('دنیا')).toBe('');
    expect(normalizer.flush()).toBe(' دنیا');
  });

  it('holds an unfinished inline code span or Markdown link', () => {
    const code = createPersianStreamNormalizer();
    expect(code.push('کد `npm run')).toBe('');
    expect(code.push(' dev` را اجرا کن')).toBe('');
    expect(code.flush()).toBe('کد `npm run dev` را اجرا کن');

    const link = createPersianStreamNormalizer();
    expect(link.push('[لینک](https://example.com')).toBe('');
    expect(link.push('/a-b?x=1)')).toBe('');
    expect(link.flush()).toBe('[لینک](https://example.com/a-b?x=1)');
  });

  it('preserves a fenced code block across chunks', () => {
    const input = 'متن\n```\nكتاب  می  رود\n```\nپایان';
    expect(runStream(input, 3)).toBe(normalizePersianText(input));
    expect(runStream(input, 3)).toContain('كتاب  می  رود');
  });

  it('keeps a held separator available at flush for an intermediate round', () => {
    const normalizer = createPersianStreamNormalizer();
    expect(normalizer.push('جستجو می‌کنم\n')).toBe('جستجو می‌کنم');
    expect(normalizer.flush()).toBe('\n');
  });

  it('does not leave trailing whitespace or blank lines', () => {
    expect(runStream('سلام دنیا\n\n', 1)).toBe('سلام دنیا');
    expect(runStream('سلام دنیا   ', 1)).toBe('سلام دنیا');
    expect(runStream('سلام.\n\n', 2)).toBe('سلام.');
  });

  it('handles empty and non-string chunks', () => {
    const normalizer = createPersianStreamNormalizer();
    expect(normalizer.push('')).toBe('');
    expect(normalizer.push(null)).toBe('');
    expect(normalizer.push(undefined)).toBe('');
    expect(normalizer.flush()).toBe('');
  });

  it('is idempotent across a second full pass', () => {
    const first = runStream('كتاب ها مي رود. سلام    دنیا!', 2);
    expect(normalizePersianText(first)).toBe(first);
  });
});

