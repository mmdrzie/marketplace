import { describe, it, expect, vi, beforeEach } from 'vitest';
import { listingRepo } from '../../src/repositories/listing.js';
import { partsService } from '../../src/domain/services/partsService.js';
import { workshopService } from '../../src/domain/services/workshopService.js';
import { defaultToolRunner, aiContentRepo, aiTenderRepo } from '../../src/domain/ai/tools.js';

beforeEach(() => vi.restoreAllMocks());

describe('ai tools (existing services, mocked)', () => {
  it('search_listings normalizes, sanitizes and caps at 6 items', async () => {
    const rows = Array.from({ length: 8 }, (_, i) => ({
      id: i + 1, slug: `car-${i}`, title: '<b>تویوتا</b>', price: 1000 + i,
      city_name: i === 0 ? 'شیراز' : 'تهران', primary_image: 'https://img/x.jpg',
      category_name: 'خودرو',
    }));
    vi.spyOn(listingRepo, 'findAll').mockResolvedValue({ data: rows as any, total: 8, page: 1, lastPage: 1 });

    const result = await defaultToolRunner.run('search_listings', { city: 'تهران' });
    expect(result?.source).toBe('listings');
    expect(result?.items).toHaveLength(6);
    expect(result?.items[0]?.title).toBe('تویوتا');
    expect(result?.items[0]?.url).toBe('/listings/car-1');
    expect(result?.items[0]?.city).toBe('تهران');
  });

  it('search_parts merges q and brand queries, deduping by id', async () => {
    const spy = vi.spyOn(partsService, 'listParts').mockImplementation(async ({ q }) => (
      q === 'لنت' ? [{ id: 1, name: 'لنت', part_number: 'A1' }, { id: 2, name: 'دیسک' }]
        : [{ id: 2, name: 'دیسک' }, { id: 3, name: 'فیلتر' }]
    ) as any);
    const result = await defaultToolRunner.run('search_parts', { q: 'لنت', brand: 'تویوتا' });
    expect(spy).toHaveBeenCalledTimes(2);
    expect(result?.items.map((i) => i.id)).toEqual(['1', '2', '3']);
    expect(result?.items[0]?.url).toBe('/parts/1');
  });

  it('search_workshops forwards specialty and city to the existing service', async () => {
    const spy = vi.spyOn(workshopService, 'listPublic').mockResolvedValue({
      rows: [{ user_id: 'u1', workshop_slug: 'best', workshop_name: '<i>تعمیرگاه</i>', specialty: 'تیونر', city: 'تهران', logo: null }],
      total: 1, page: 1, limit: 6,
    } as any);
    const result = await defaultToolRunner.run('search_workshops', { specialty: 'تیونر', city: 'تهران' });
    expect(spy).toHaveBeenCalledWith(expect.objectContaining({ q: 'تیونر', city: 'تهران' }));
    expect(result?.items[0]).toMatchObject({ title: 'تعمیرگاه', city: 'تهران', url: '/workshops/best', source: 'workshops' });
  });

  it('search_tenders keeps active tenders only and matches q', async () => {
    vi.spyOn(aiTenderRepo, 'findAll').mockResolvedValue([
      { id: 1, title: 'مناقصه لنت', description: 'خودرو', status: 'active', budgetMin: 100, budgetMax: null },
      { id: 2, title: 'مناقصه قدیمی', description: '', status: 'closed', budgetMin: 0, budgetMax: 0 },
    ] as any);
    const result = await defaultToolRunner.run('search_tenders', { q: 'لنت' });
    expect(result?.items).toHaveLength(1);
    expect(result?.items[0]).toMatchObject({ id: '1', url: '/tenders/1', source: 'tenders' });
  });

  it('search_content routes news to /news and other types to /encyclopedia', async () => {
    vi.spyOn(aiContentRepo, 'findAll').mockResolvedValue([
      { id: 1, title: 'خبر', slug: 'news-1', excerpt: '', coverImage: null, contentType: { slug: 'news' } },
      { id: 2, title: 'راهنما', slug: 'guide-1', excerpt: '', coverImage: null, contentType: { slug: 'guide' } },
    ] as any);
    const result = await defaultToolRunner.run('search_content', { q: 'خودرو' });
    expect(result?.items.map((i) => i.url)).toEqual(['/news/news-1', '/encyclopedia/guide-1']);
  });

  it('rejects unknown tools and invalid arguments safely', async () => {
    expect(await defaultToolRunner.run('drop_tables', {})).toBeNull();
    const result = await defaultToolRunner.run('search_listings', { yearFrom: 'not-a-number' });
    expect(result).toEqual({ source: 'listings', items: [] });
  });
});
