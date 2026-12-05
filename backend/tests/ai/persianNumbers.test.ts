import { describe, expect, it } from 'vitest';
import { normalizePersianNumbers } from '../../src/domain/ai/persianNumbers.js';

describe('normalizePersianNumbers', () => {
  it('converts a number word before a scale', () => {
    expect(normalizePersianNumbers('پانصد میلیون')).toBe('500 میلیون');
    expect(normalizePersianNumbers('دو میلیارد')).toBe('2 میلیارد');
    expect(normalizePersianNumbers('پنجاه درصد')).toBe('50 درصد');
    expect(normalizePersianNumbers('دو هزار کیلومتر')).toBe('2 هزار کیلومتر');
  });

  it('converts additive groups before a scale', () => {
    expect(normalizePersianNumbers('صد و پنجاه میلیون')).toBe('150 میلیون');
    expect(normalizePersianNumbers('بیست و پنج هزار')).toBe('25 هزار');
    expect(normalizePersianNumbers('یکصد و بیست و یک میلیون')).toBe('121 میلیون');
  });

  it('handles separate scaled groups in one phrase', () => {
    expect(normalizePersianNumbers('دو میلیارد و پانصد میلیون')).toBe(
      '2 میلیارد و 500 میلیون',
    );
    expect(normalizePersianNumbers('یک میلیون و دویست هزار')).toBe(
      '1 میلیون و 200 هزار',
    );
  });

  it('does not convert numbers without a scale or unit', () => {
    expect(normalizePersianNumbers('دو تا ماشین')).toBe('دو تا ماشین');
    expect(normalizePersianNumbers('سه نفر آمدند')).toBe('سه نفر آمدند');
    expect(normalizePersianNumbers('پژو ۲۰۷')).toBe('پژو ۲۰۷');
  });

  it('leaves ambiguous adjacent number words untouched', () => {
    expect(normalizePersianNumbers('دو سه میلیون')).toBe('دو سه میلیون');
    expect(normalizePersianNumbers('پنج و بیست میلیون')).toBe('پنج و بیست میلیون');
    expect(normalizePersianNumbers('یک و نیم میلیون')).toBe('یک و نیم میلیون');
    expect(normalizePersianNumbers('نه، میلیون نمی‌خوام')).toBe(
      'نه، میلیون نمی‌خوام',
    );
    expect(normalizePersianNumbers('تا نه میلیون')).toBe('تا 9 میلیون');
  });

  it('does not touch Latin text or URLs', () => {
    expect(normalizePersianNumbers('VIN 207 ABC')).toBe('VIN 207 ABC');
    expect(normalizePersianNumbers('https://example.com/۲۰۷')).toBe(
      'https://example.com/۲۰۷',
    );
  });
});
