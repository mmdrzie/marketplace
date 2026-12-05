import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { BookOpen, Newspaper } from 'lucide-react';
import { getArticle, getArticles, getRelatedArticles } from '@/lib/contentApi';
import {
  buildArticlesHref,
  getArticleFamily,
  sortArticles,
  toCardContent,
} from '@/lib/contentHub';
import { ContentCard } from '@/components/content/ContentCard';
import { ContentDetail } from '@/components/content/ContentDetail';
import { ArticleViewTracker } from '@/components/content/ArticleViewTracker';
import { ReadingProgress } from '@/components/content/ReadingProgress';
import { FadeIn } from '@/components/common/MotionDiv';

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';

type ArticleParams = { slug: string };

export async function generateMetadata({
  params,
}: {
  params: Promise<ArticleParams>;
}): Promise<Metadata> {
  const { slug } = await params;
  const content = await getArticle(slug);

  if (!content) {
    return { title: 'مطلب یافت نشد' };
  }

  const title = content.metaTitle || content.title;
  const description = content.metaDescription || content.excerpt;
  const image = content.ogImage || content.coverImage;
  let imageUrl: string | undefined;
  if (image) {
    try {
      imageUrl = new URL(image, SITE_URL).toString();
    } catch {
      imageUrl = undefined;
    }
  }

  return {
    title,
    description,
    alternates: { canonical: content.canonicalUrl || `/articles/${content.slug}` },
    openGraph: {
      type: 'article',
      title,
      description,
      url: `${SITE_URL}/articles/${content.slug}`,
      siteName: 'Team Decision',
      locale: 'fa_IR',
      publishedTime: content.publishedAt ?? undefined,
      modifiedTime: content.updatedAt,
      authors: content.author ? [content.author.name] : ['تحریریه تیم دیسیژن'],
      section: content.category?.title,
      tags: content.tags.map((tag) => tag.label),
      images: imageUrl ? [{ url: imageUrl, alt: content.title }] : undefined,
    },
    twitter: {
      card: imageUrl ? 'summary_large_image' : 'summary',
      title,
      description,
      images: imageUrl ? [imageUrl] : undefined,
    },
    robots: content.robots ?? undefined,
  };
}

export default async function ArticlePage({
  params,
}: {
  params: Promise<ArticleParams>;
}) {
  const { slug } = await params;
  const content = await getArticle(slug);

  if (!content) notFound();

  const [related, allContents] = await Promise.all([getRelatedArticles(content.id), getArticles()]);
  const family = getArticleFamily(content);
  const fallbackRelated = sortArticles(
    (allContents ?? [])
      .filter((item) => item.id !== content.id)
      .filter((item) => getArticleFamily(item) === family),
  ).slice(0, 3);
  const relatedItems = related.length > 0 ? related : fallbackRelated;

  const articleUrl = `${SITE_URL}/articles/${content.slug}`;
  const image = content.ogImage || content.coverImage;
  let imageUrl: string | undefined;
  if (image) {
    try {
      imageUrl = new URL(image, SITE_URL).toString();
    } catch {
      imageUrl = undefined;
    }
  }

  const articleJsonLd = {
    '@context': 'https://schema.org',
    '@type': family === 'news' ? 'NewsArticle' : 'Article',
    headline: content.title,
    description: content.metaDescription || content.excerpt,
    image: imageUrl ? [imageUrl] : undefined,
    datePublished: content.publishedAt ?? content.createdAt,
    dateModified: content.updatedAt,
    inLanguage: 'fa-IR',
    mainEntityOfPage: { '@type': 'WebPage', '@id': articleUrl },
    url: articleUrl,
    articleSection: content.category?.title,
    keywords: content.tags.map((tag) => tag.label).join(', '),
    author: {
      '@type': content.author ? 'Person' : 'Organization',
      name: content.author?.name || 'تحریریه تیم دیسیژن',
    },
    publisher: {
      '@type': 'Organization',
      name: 'Team Decision',
      url: SITE_URL,
    },
  };

  const breadcrumbJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      {
        '@type': 'ListItem',
        position: 1,
        name: 'خانه',
        item: SITE_URL,
      },
      {
        '@type': 'ListItem',
        position: 2,
        name: 'اخبار و دانش',
        item: `${SITE_URL}/articles`,
      },
      ...(content.category
        ? [
            {
              '@type': 'ListItem',
              position: 3,
              name: content.category.title,
              item: `${SITE_URL}${buildArticlesHref({
                section: family,
                category: content.category.slug,
              })}`,
            },
          ]
        : []),
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(articleJsonLd).replace(/</g, '\\u003c') }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd).replace(/</g, '\\u003c') }}
      />

      <ReadingProgress />
      <ArticleViewTracker contentId={content.id} />

      <div className="relative min-h-screen overflow-hidden text-foreground">
        <div className="pointer-events-none absolute bottom-0 right-1/4 z-0 h-[400px] w-[400px] rounded-full bg-primary/5 blur-[130px]" />

        <FadeIn>
          <div className="relative z-10 mx-auto max-w-5xl px-4 pt-8 md:pt-10">
            <nav
              aria-label="مسیر صفحه"
              className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground"
            >
              <Link href="/" className="transition-colors hover:text-primary">
                خانه
              </Link>
              <span aria-hidden="true">/</span>
              <Link href="/articles" className="transition-colors hover:text-primary">
                اخبار و دانش
              </Link>
              {content.category && (
                <>
                  <span aria-hidden="true">/</span>
                  <Link
                    href={buildArticlesHref({ section: family, category: content.category.slug })}
                    className="transition-colors hover:text-primary"
                  >
                    {content.category.title}
                  </Link>
                </>
              )}
            </nav>
          </div>

          <div className="relative z-10">
            <ContentDetail content={content} />
          </div>

          {relatedItems.length > 0 && (
            <section
              aria-labelledby="related-heading"
              className="relative z-10 mx-auto max-w-6xl px-4 pb-16 pt-4 md:pb-20"
            >
              <div className="mb-6 flex flex-wrap items-end justify-between gap-3 border-b border-border-subtle pb-4">
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-primary/20 bg-primary/10 text-primary">
                    {family === 'news' ? (
                      <Newspaper className="h-5 w-5" aria-hidden="true" />
                    ) : (
                      <BookOpen className="h-5 w-5" aria-hidden="true" />
                    )}
                  </span>
                  <div>
                    <h2 id="related-heading" className="text-lg font-bold text-foreground md:text-xl">
                      بیشتر بخوانید
                    </h2>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      مطالب مرتبط از اخبار و دانش
                    </p>
                  </div>
                </div>
                <Link
                  href={buildArticlesHref({ section: family })}
                  className="text-[11px] font-medium text-primary transition-colors hover:text-foreground md:text-xs"
                >
                  همه مطالب
                </Link>
              </div>

              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {relatedItems.map((item) => (
                  <ContentCard key={item.id} content={toCardContent(item)} />
                ))}
              </div>
            </section>
          )}
        </FadeIn>
      </div>
    </>
  );
}
