import { permanentRedirect } from 'next/navigation';

export default async function EncyclopediaCategoryRedirect({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  permanentRedirect(`/articles?section=knowledge&categoryId=${encodeURIComponent(id)}`);
}
