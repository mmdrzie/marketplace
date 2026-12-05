import { describe, expect, it } from 'vitest';
import { latinForSpeech } from './latinSpeech';

describe('latinForSpeech', () => {
  it('speaks common automotive acronyms instead of dropping them', () => {
    expect(latinForSpeech('SUV')).toBe('اس یو وی');
    expect(latinForSpeech('MVM')).toBe('امویام');
    expect(latinForSpeech('BMW')).toBe('بی ام و');
    expect(latinForSpeech('ABS و ESP')).toBe('ای بی اس و ای اس پی');
    expect(latinForSpeech('4WD')).toBe('چهار چرخ محرک');
    expect(latinForSpeech('AWD')).toBe('تمام چرخ محرک');
  });

  it('speaks alphanumeric model codes letter by letter with digits', () => {
    expect(latinForSpeech('هایما S5')).toBe('هایما اس 5');
    expect(latinForSpeech('تیگو X33')).toBe('تیگو ایکس 33');
    expect(latinForSpeech('چری CS35')).toBe('چری سی اس 35');
    expect(latinForSpeech('پژو 207')).toBe('پژو 207');
    expect(latinForSpeech('موتور 2000cc')).toBe('موتور 2000 سی سی');
    expect(latinForSpeech('پژو 207GT')).toBe('پژو 207 جی تی');
    expect(latinForSpeech('تویوتا 4Runner')).toBe('تویوتا فور رانر');
    expect(latinForSpeech('4x4')).toBe('چهار در چهار');
  });

  it('speaks trims and brands in Persian', () => {
    expect(latinForSpeech('تیگو 8 Pro')).toBe('تیگو 8 پرو');
    expect(latinForSpeech('هایما S5 Plus')).toBe('هایما اس 5 پلاس');
    expect(latinForSpeech('Toyota Camry')).toBe('تویوتا کمری');
    expect(latinForSpeech('Land Rover')).toBe('لندرور');
    expect(latinForSpeech('Mercedes Benz')).toBe('مرسدس بنز');
  });

  it('removes a Persian suffix attached to a model code', () => {
    expect(latinForSpeech('هایما S5‌ای')).toBe('هایما اس 5');
    expect(latinForSpeech('SUVها')).toBe('اس یو وی ها');
  });

  it('handles hyphenated models', () => {
    expect(latinForSpeech('X-Trail')).toBe('ایکس تریل');
    expect(latinForSpeech('C-HR')).toBe('سی اچ آر');
    expect(latinForSpeech('CR-V')).toBe('سی آر وی');
  });

  it('does not change URLs or emails', () => {
    expect(latinForSpeech('https://example.com/SUV')).toBe('https://example.com/SUV');
    const email = latinForSpeech('mail me at test@example.com');
    expect(email).toContain('test@example.com');
    expect(email).not.toContain('mail me at');
  });

  it('keeps unknown long words grammatical instead of dropping them', () => {
    expect(latinForSpeech('مدل QWERT')).toBe('مدل مدل');
    expect(latinForSpeech('مدل XYZ')).toBe('مدل ایکس وای زد');
  });
});
