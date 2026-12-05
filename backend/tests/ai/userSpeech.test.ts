import { describe, expect, it } from 'vitest';
import {
  correctDomainTerms,
  normalizeUserSpeech,
  prepareAssistantInput,
  prepareAssistantInputWithReport,
  prepareUserMessage,
} from '../../src/domain/ai/userSpeech.js';

describe('normalizeUserSpeech', () => {
  it('canonicalises Persian letters, diacritics and spacing', () => {
    expect(normalizeUserSpeech('  كيفيتِ  خوب،  يَا  ')).toBe('کیفیت خوب، یا');
    expect(normalizeUserSpeech('سلام\nدنیا')).toBe('سلام دنیا');
  });

  it('converts Persian and Arabic digits to ASCII', () => {
    expect(normalizeUserSpeech('پژو ۲۰۷ مدل ۱۴۰۲')).toBe('پژو 207 مدل 1402');
    expect(normalizeUserSpeech('بودجه ٥٠٠ ملیون')).toBe('بودجه 500 میلیون');
    expect(normalizeUserSpeech('۱٫۵ میلیون')).toBe('1.5 میلیون');
  });

  it('joins split verb prefixes and fixes spoken units', () => {
    expect(normalizeUserSpeech('می خوام یه ماشین')).toBe('میخوام یه ماشین');
    expect(normalizeUserSpeech('نمی تونم بیشتر بدم')).toBe('نمیتونم بیشتر بدم');
    expect(normalizeUserSpeech('تا ۵۰۰ تومن')).toBe('تا 500 تومان');
    expect(normalizeUserSpeech('پونصد میلیون')).toBe('500 میلیون');
    expect(normalizeUserSpeech('یه میلیون و پونصد هزار تومن')).toBe(
      '1 میلیون و 500 هزار تومان',
    );
  });

  it('leaves URLs and Latin identifiers intact', () => {
    expect(normalizeUserSpeech('https://example.com/پژو')).toBe(
      'https://example.com/پژو',
    );
    expect(normalizeUserSpeech('مدل 207 GT')).toBe('مدل 207 GT');
  });
});

describe('correctDomainTerms', () => {
  it('repairs common brand misspellings from speech', () => {
    expect(correctDomainTerms('یه پجو ۲۰۷').text).toBe('یه پژو 207');
    expect(correctDomainTerms('کوماسو می‌خوام').text).toBe('کوماتسو می‌خوام');
    expect(correctDomainTerms('یه هیما داری؟').text).toBe('یه هایما داری؟');
    expect(correctDomainTerms('کویک یا طیبا').text).toBe('کوییک یا تیبا');
    expect(correctDomainTerms('یه لوردر داری؟').text).toBe('یه لودر داری؟');
    expect(correctDomainTerms('بلدزر یا جرثقیل').text).toBe('بلدوزر یا جرثقیل');
  });

  it('repairs a city with a clear edit-distance winner', () => {
    expect(correctDomainTerms('در تهرن هستم').text).toBe('در تهران هستم');
    expect(correctDomainTerms('دنبال تعمیرگاه در اصفهون').text).toBe(
      'دنبال تعمیرگاه در اصفهان',
    );
  });

  it('leaves protected everyday words and names alone', () => {
    expect(correctDomainTerms('زندان').text).toBe('زندان');
    expect(correctDomainTerms('سلمان').text).toBe('سلمان');
    expect(correctDomainTerms('سینا').text).toBe('سینا');
    expect(correctDomainTerms('بیام').text).toBe('بیام');
    expect(correctDomainTerms('او پرید').text).toBe('او پرید');
    expect(correctDomainTerms('شهریور').text).toBe('شهریور');
    expect(correctDomainTerms('کاشانه').text).toBe('کاشانه');
    expect(correctDomainTerms('قیمت بنزین').text).toBe('قیمت بنزین');
    expect(correctDomainTerms('بنزین یا بنزینی').text).toBe('بنزین یا بنزینی');
  });

  it('does not touch Latin, numbers or technical identifiers', () => {
    expect(correctDomainTerms('VIN 207 ABC').text).toBe('VIN 207 ABC');
    expect(correctDomainTerms('لینک https://example.com/peugeot').text).toBe(
      'لینک https://example.com/peugeot',
    );
  });

  it('reports each replacement for diagnostics', () => {
    const result = correctDomainTerms('پجو و کوماسو');
    expect(result.corrections).toEqual([
      { from: 'پجو', to: 'پژو', kind: 'brand' },
      { from: 'کوماسو', to: 'کوماتسو', kind: 'brand' },
    ]);
  });
});

describe('prepareUserMessage', () => {
  it('applies full repair only to voice turns', () => {
    expect(prepareUserMessage('پجو ۲۰۷', { mode: 'voice' }).text).toBe('پژو 207');
    expect(prepareUserMessage('پجو ۲۰۷', { mode: 'text' }).text).toBe('پجو 207');
  });
});

describe('prepareAssistantInput', () => {
  it('rewrites only user messages and preserves the rest', () => {
    const input = {
      messages: [
        { role: 'user' as const, content: 'پجو ۲۰۷' },
        { role: 'assistant' as const, content: 'پژو ۲۰۷ داریم' },
        { role: 'user' as const, content: 'کوماسو' },
      ],
      context: { city: 'تهران' },
      mode: 'voice' as const,
    };

    const prepared = prepareAssistantInput(input);
    expect(prepared.messages.map((message) => message.content)).toEqual([
      'پژو 207',
      'پژو ۲۰۷ داریم',
      'کوماتسو',
    ]);
    expect(prepared.context).toEqual({ city: 'تهران' });
    expect(input.messages[0]!.content).toBe('پجو ۲۰۷');
  });

  it('reports raw, repaired text and corrections for opt-in tracing', () => {
    const report = prepareAssistantInputWithReport({
      messages: [{ role: 'user', content: 'یه پجو تا پونصد میلیون' }],
      mode: 'voice',
    });

    expect(report.input.messages[0]!.content).toBe('یه پژو تا 500 میلیون');
    expect(report.repairedMessages).toEqual([
      {
        raw: 'یه پجو تا پونصد میلیون',
        text: 'یه پژو تا 500 میلیون',
        corrections: [{ from: 'پجو', to: 'پژو', kind: 'brand' }],
      },
    ]);
  });
});
