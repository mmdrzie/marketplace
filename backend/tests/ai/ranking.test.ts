import { describe, it, expect } from 'vitest';
import { rankItems, scoreItem, dedupeItems } from '../../src/domain/ai/ranking.js';
import type { AiFilter, AiToolItem } from '../../src/domain/ai/types.js';

const filters: AiFilter[] = [
  { key: 'city', label: 'شهر', value: 'تهران' },
  { key: 'brand', label: 'برند', value: 'toyota' },
  { key: 'yearFrom', label: 'سال از', value: '2020' },
  { key: 'yearTo', label: 'سال تا', value: '2020' },
  { key: 'priceMin', label: 'قیمت از', value: '100000000' },
  { key: 'priceMax', label: 'قیمت تا', value: '600000000' },
];

const items: AiToolItem[] = [
  {
    id: 'a2', type: 'listing', title: 'تویوتا کرولا 2020', subtitle: 'تهران', city: 'تهران',
    price: 400000000, brand: 'toyota', year: 2020, url: '/listings/a2', source: 'listings',
  },
  {
    id: 'b1', type: 'part', title: 'لنت ترمز تویوتا', subtitle: 'قطعه ژاپن',
    price: 1200000, brand: 'toyota', url: '/parts/b1', source: 'parts',
  },
  {
    id: 'c1', type: 'content', title: 'راهنمای نگهداری خودرو', subtitle: '',
    url: '/news/c1', source: 'content',
  },
];

describe('ai ranking (pure)', () => {
  it('scores relevance + filter coverage and clamps to 0..100', () => {
    const scores = items.map((i) => scoreItem(i, { filters, query: 'تویوتا تهران' }));
    for (const score of scores) {
      expect(score).toBeGreaterThanOrEqual(0);
      expect(score).toBeLessThanOrEqual(100);
    }
    expect(scores[0]).toBeGreaterThan(scores[1]);
    expect(scores[1]).toBeGreaterThan(scores[2]);
  });

  it('is deterministic, including tie-breaking by source and id', () => {
    const first = rankItems(items, { filters, query: 'تویوتا تهران' }).map((i) => i.id);
    const second = rankItems([...items].reverse(), { filters, query: 'تویوتا تهران' }).map((i) => i.id);
    expect(first).toEqual(second);
    expect(first[0]).toBe('a2');

    const tied: AiToolItem[] = [
      { id: '9', type: 'tender', title: 'مناقصه', url: '/tenders/9', source: 'tenders' },
      { id: '1', type: 'tender', title: 'مناقصه', url: '/tenders/1', source: 'tenders' },
    ];
    expect(rankItems(tied, { filters: [], query: '' }).map((i) => i.id)).toEqual(['1', '9']);
  });

  it('attaches matchScore to every result', () => {
    for (const item of rankItems(items, { filters, query: 'تویوتا' })) {
      expect(item.matchScore).toBeTypeOf('number');
    }
  });

  it('drops duplicate source/id pairs across tool rounds', () => {
    expect(dedupeItems([...items, items[0]!])).toHaveLength(3);
  });
});
