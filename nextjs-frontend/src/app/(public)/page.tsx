import HomeClient from '@/components/home/HomeClient';
import { AiOrbButton } from '@/components/ai/AiOrbButton';
import api, { apiGet } from '@/lib/api';
import type { Category, Listing } from '@/types';
import type { Content } from '@/types/content';
import type { PublicStats } from '@/components/home/homeData';

async function safe<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await fn();
  } catch {
    return fallback;
  }
}

export default async function HomePage() {
  const [categories, listings, contents, stats] = await Promise.all([
    safe(() => apiGet<Category[]>('/categories'), [] as Category[]),
    safe(
      () => apiGet<Listing[]>('/listings', { params: { sort: 'newest', per_page: 8 } }),
      [] as Listing[],
    ),
    safe(async () => (await api.get('/v2/contents')).data.data as Content[], [] as Content[]),
    safe(
      () => apiGet<PublicStats>('/stats/public'),
      { activeListings: 0, totalUsers: 0, totalProvinces: 0, approvedDealers: 0 } as PublicStats,
    ),
  ]);

  return (
    <>
      <HomeClient
        initialCategories={categories}
        initialListings={listings}
        initialContents={contents}
        initialStats={stats}
      />
      <AiOrbButton />
    </>
  );
}
