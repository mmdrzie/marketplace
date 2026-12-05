import { describe, expect, it } from 'vitest';
import { extractFilters } from '../../src/domain/ai/filters.js';
import { prepareAssistantInput } from '../../src/domain/ai/userSpeech.js';
import type { AiFilter } from '../../src/domain/ai/types.js';

function filtersFor(content: string): AiFilter[] {
  return extractFilters(
    prepareAssistantInput({
      messages: [{ role: 'user', content }],
      mode: 'voice',
    }),
  );
}

function price(filters: AiFilter[], key: 'priceMax' | 'priceMin'): string | undefined {
  return filters.find((filter) => filter.key === key)?.value;
}

describe('price filters with spoken numbers', () => {
  it('understands million and billion scales', () => {
    expect(price(filtersFor('ماشین تا پونصد میلیون'), 'priceMax')).toBe('500000000');
    expect(price(filtersFor('بودجه تا ۲ میلیارد'), 'priceMax')).toBe('2000000000');
    expect(price(filtersFor('قیمت از ۵۰۰ میلیون'), 'priceMin')).toBe('500000000');
  });

  it('understands thousand and million groups', () => {
    expect(price(filtersFor('لنت تا ۵۰۰ هزار تومان'), 'priceMax')).toBe('500000');
    expect(price(filtersFor('تا ۲۰۰ هزار تومان'), 'priceMax')).toBe('200000');
    expect(price(filtersFor('تا ۲ میلیون'), 'priceMax')).toBe('2000000');
    expect(price(filtersFor('تا ۱٫۵ میلیون'), 'priceMax')).toBe('1500000');
    expect(price(filtersFor('تا ۱ میلیون و ۲۰۰ هزار تومان'), 'priceMax')).toBe(
      '1200000',
    );
    expect(price(filtersFor('تا ۲ میلیارد و ۵۰۰ میلیون'), 'priceMax')).toBe(
      '2500000000',
    );
  });

  it('does not emit a misleading filter for an ambiguous bare tuman amount', () => {
    expect(price(filtersFor('ماشین تا ۵۰۰ تومان'), 'priceMax')).toBeUndefined();
    expect(price(filtersFor('ماشین تا ۵۰۰'), 'priceMax')).toBe('500');
    expect(price(filtersFor('ماشین تا ۱۴۰۲'), 'priceMax')).toBeUndefined();
  });
});
