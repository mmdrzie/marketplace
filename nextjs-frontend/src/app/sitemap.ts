import type { MetadataRoute } from 'next';
import { getArticles } from '@/lib/contentApi';
import { apiGet } from '@/lib/api';
import type { Listing } from '@/types';

// Keep the sitemap in sync with the content API instead of freezing it at build time.
export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://yourdomain.ir';
  const [contents, listings] = await Promise.all([
    getArticles().then((items) => items ?? []),
    apiGet<Listing[]>('/listings', { params: { sort: 'newest', per_page: 100 } }).catch(() => [] as Listing[]),
  ]);

  const contentEntries: MetadataRoute.Sitemap = contents.map((content) => ({
    url: `${baseUrl}/articles/${content.slug}`,
    lastModified: new Date(content.updatedAt),
    changeFrequency: 'weekly',
    priority: content.contentType.slug === 'news' ? 0.75 : 0.7,
  }));

  return [
    {
      url: baseUrl,
      lastModified: new Date(),
      changeFrequency: 'daily',
      priority: 1,
    },
    {
      url: `${baseUrl}/articles`,
      lastModified: new Date(),
      changeFrequency: 'daily',
      priority: 0.85,
    },
    {
      url: `${baseUrl}/search`,
      lastModified: new Date(),
      changeFrequency: 'daily',
      priority: 0.8,
    },
    {
      url: `${baseUrl}/ai`,
      lastModified: new Date(),
      changeFrequency: 'weekly',
      priority: 0.7,
    },
    ...['sedan', 'motorcycles', 'tractor-head', 'trailer', 'truck', 'light-truck', 'industrial-machinery', 'agricultural-machinery', 'construction-machinery', 'bus-van', 'parts'].map((slug) => ({
      url: `${baseUrl}/categories/${slug}`,
      lastModified: new Date(),
      changeFrequency: 'daily' as const,
      priority: 0.9,
    })),
    ...contentEntries,
    ...listings.map((listing) => ({
      url: `${baseUrl}/listings/${listing.slug}`,
      lastModified: listing.created_at ? new Date(listing.created_at) : new Date(),
      changeFrequency: 'daily' as const,
      priority: 0.85,
    })),
  ];
}
