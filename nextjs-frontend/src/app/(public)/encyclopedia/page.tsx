import { permanentRedirect } from 'next/navigation';

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function EncyclopediaRedirect({ searchParams }: { searchParams: SearchParams }) {
  const resolved = await searchParams;
  const params = new URLSearchParams({ section: 'knowledge' });

  for (const key of ['type', 'category', 'tag', 'q'] as const) {
    const value = resolved[key];
    const first = Array.isArray(value) ? value[0] : value;
    if (first) params.set(key, first);
  }

  permanentRedirect(`/articles?${params.toString()}`);
}
