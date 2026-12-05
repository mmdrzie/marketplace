import { permanentRedirect } from 'next/navigation';

export default async function EncyclopediaArticleRedirect({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  permanentRedirect(`/articles/${encodeURIComponent(slug)}`);
}
