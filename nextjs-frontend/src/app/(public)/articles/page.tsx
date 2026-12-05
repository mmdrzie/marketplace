import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft, BookOpen, Flame, Newspaper, Tag } from 'lucide-react';
import { getArticles, getContentCategories, getContentTypes } from '@/lib/contentApi';
import {
  buildArticlesHref,
  countByFamily,
  filterArticles,
  getCategoryBuckets,
  getNewestDate,
  getTopTags,
  getTypeBuckets,
  hasActiveFilters,
  normalizeHubFilters,
  pickLeadArticle,
  sortArticles,
  toCardContent,
  type SearchParamsLike,
} from '@/lib/contentHub';
import { toPersianNumber } from '@/lib/utils';
import { FadeIn } from '@/components/common/MotionDiv';
import { ContentCard } from '@/components/content/ContentCard';
import { ContentCompact } from '@/components/content/ContentCompact';
import { CategoryTile } from '@/components/content/CategoryTile';
import { ContentEmptyState } from '@/components/content/ContentEmptyState';
import { HubFilterChips, type FilterChipItem } from '@/components/content/HubFilterChips';
import { HubHero } from '@/components/content/HubHero';
import { HubTabs } from '@/components/content/HubTabs';
import { SectionHeading } from '@/components/content/SectionHeading';

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';

export const metadata: Metadata = {
  title: 'اخبار و دانش',
  description:
    'آخرین اخبار بازار خودرو و ماشین‌آلات به‌همراه دانشنامه فنی، راهنمای خرید، آموزش و نکات نگهداری خودرو.',
  alternates: { canonical: '/articles' },
  openGraph: {
    title: 'اخبار و دانش | Team Decision',
    description:
      'از تازه‌ترین خبرهای بازار خودرو تا راهنماهای تخصصی و آموزش‌های نگهداری، همه در یک صفحه.',
    type: 'website',
    locale: 'fa_IR',
    siteName: 'Team Decision',
  },
  twitter: {
    card: 'summary',
    title: 'اخبار و دانش | Team Decision',
    description:
      'از تازه‌ترین خبرهای بازار خودرو تا راهنماهای تخصصی و آموزش‌های نگهداری، همه در یک صفحه.',
  },
};

function countLabel(count: number, singular: string): string {
  return `${toPersianNumber(count)} ${singular}`;
}

function ResultsHeader({
  title,
  eyebrow,
  count,
  clearHref,
}: {
  title: string;
  eyebrow: string;
  count: number;
  clearHref: string;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3 border-b border-border-subtle pb-4">
      <div className="min-w-0">
        <p className="mb-1 text-[11px] font-medium text-primary">{eyebrow}</p>
        <h2 className="truncate text-lg font-bold text-foreground md:text-xl">{title}</h2>
      </div>
      <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
        <span>{countLabel(count, 'مطلب')}</span>
        <Link
          href={clearHref}
          className="rounded-full border border-border-subtle bg-surface/40 px-3 py-1.5 font-medium text-foreground transition-colors hover:border-primary/25 hover:text-primary"
        >
          پاک کردن فیلترها
        </Link>
      </div>
    </div>
  );
}

function ResultsGrid({ items }: { items: ReturnType<typeof sortArticles> }) {
  if (items.length === 0) {
    return (
      <ContentEmptyState
        title="موردی پیدا نشد"
        description="با این فیلترها محتوایی وجود ندارد. فیلترها را پاک کن یا بخش دیگری را امتحان کن."
        actions={[
          { href: '/articles', label: 'همه مطالب', primary: true },
          { href: '/articles?section=knowledge', label: 'دانشنامه' },
        ]}
      />
    );
  }

  return (
    <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
      {items.map((content) => (
        <ContentCard key={content.id} content={content} />
      ))}
    </div>
  );
}

export default async function ArticlesPage({
  searchParams,
}: {
  searchParams: Promise<SearchParamsLike>;
}) {
  const resolvedSearchParams = await searchParams;
  const filters = normalizeHubFilters(resolvedSearchParams);

  const [contents, types, categories] = await Promise.all([
    getArticles(),
    getContentTypes(),
    getContentCategories(),
  ]);

  const allContents = (contents ?? []).map(toCardContent);
  const hasError = contents === null;
  const counts = countByFamily(allContents);
  const newestDate = getNewestDate(allContents);
  const activeFilters = hasActiveFilters(filters);

  const newsAll = filterArticles(allContents, { section: 'news' });
  const knowledgeAll = filterArticles(allContents, { section: 'knowledge' });
  const newsCategories = getCategoryBuckets(categories, allContents, 'news');
  const knowledgeCategories = getCategoryBuckets(categories, allContents, 'knowledge');
  const knowledgeTypes = getTypeBuckets(types, allContents, 'knowledge');
  const topTags = getTopTags(allContents);

  const newsLead = pickLeadArticle(newsAll);
  const newsLatest = sortArticles(newsAll)
    .filter((content) => content.id !== newsLead?.id)
    .slice(0, 3);
  const latestKnowledge = sortArticles(knowledgeAll).slice(0, 6);
  const popular = [...allContents].sort((a, b) => b.views - a.views).slice(0, 3);
  const knowledgePreview = sortArticles(knowledgeAll).slice(0, 3);
  const newsPreview = sortArticles(newsAll).slice(0, 3);

  const isNewsSection = filters.section === 'news';
  const isKnowledgeSection = filters.section === 'knowledge';
  const isFilteredView = activeFilters || hasError;

  const focusedItems = isNewsSection
    ? sortArticles(filterArticles(allContents, { ...filters, section: 'news' }))
    : sortArticles(filterArticles(allContents, { ...filters, section: 'knowledge' }));
  const focusedLead = isNewsSection && !activeFilters ? pickLeadArticle(focusedItems) : undefined;
  const focusedRest = focusedLead
    ? focusedItems.filter((content) => content.id !== focusedLead.id)
    : focusedItems;

  const tagLabel =
    topTags.find((tag) => tag.slug === filters.tag)?.label ??
    allContents.flatMap((content) => content.tags).find((tag) => tag.slug === filters.tag)?.label;
  const allCategoryBuckets = [...newsCategories, ...knowledgeCategories];
  const categoryLabel = allCategoryBuckets.find(
    (category) => category.slug === filters.category,
  )?.title;
  const categoryIdLabel = allCategoryBuckets.find(
    (category) => String(category.id) === String(filters.categoryId),
  )?.title;
  const typeLabel = types.find((type) => type.slug === filters.type)?.label;

  const resultsTitle = filters.q
    ? `نتایج جستجو برای «${filters.q}»`
    : tagLabel
      ? `مطالب با برچسب «${tagLabel}»`
      : categoryLabel ?? categoryIdLabel ?? typeLabel ?? 'همه مطالب';
  const resultsEyebrow = filters.q ? 'جستجو' : 'نتایج فیلتر';

  const newsCategoryChips: FilterChipItem[] = [
    {
      key: 'all',
      label: 'همه اخبار',
      href: buildArticlesHref({ section: 'news', q: filters.q }),
      count: newsAll.length,
      active: !filters.category && !filters.categoryId && !filters.q,
    },
    ...newsCategories.map((category) => ({
      key: category.slug,
      label: category.title,
      href: buildArticlesHref({ section: 'news', category: category.slug, q: filters.q }),
      count: category.count,
      active: filters.category === category.slug || String(filters.categoryId) === String(category.id),
    })),
  ];

  const knowledgeTypeChips: FilterChipItem[] = [
    {
      key: 'all',
      label: 'همه نوع‌ها',
      href: buildArticlesHref({
        section: 'knowledge',
        category: filters.category,
        categoryId: filters.categoryId,
        q: filters.q,
      }),
      count: knowledgeAll.length,
      active: !filters.type,
    },
    ...knowledgeTypes.map((type) => ({
      key: type.slug,
      label: type.label,
      href: buildArticlesHref({
        section: 'knowledge',
        type: type.slug,
        category: filters.category,
        categoryId: filters.categoryId,
        q: filters.q,
      }),
      count: type.count,
      active: filters.type === type.slug,
    })),
  ];

  const knowledgeCategoryChips: FilterChipItem[] = [
    {
      key: 'all',
      label: 'همه دسته‌ها',
      href: buildArticlesHref({ section: 'knowledge', type: filters.type, q: filters.q }),
      count: knowledgeAll.length,
      active: !filters.category && !filters.categoryId,
    },
    ...knowledgeCategories.map((category) => ({
      key: category.slug,
      label: category.title,
      href: buildArticlesHref({
        section: 'knowledge',
        type: filters.type,
        category: category.slug,
        q: filters.q,
      }),
      count: category.count,
      active: filters.category === category.slug || String(filters.categoryId) === String(category.id),
    })),
  ];

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: 'اخبار و دانش',
    description:
      'آخرین اخبار بازار خودرو و ماشین‌آلات به‌همراه دانشنامه فنی، راهنمای خرید، آموزش و نکات نگهداری خودرو.',
    url: `${SITE_URL}/articles`,
    mainEntity: {
      '@type': 'ItemList',
      numberOfItems: allContents.length,
      itemListElement: allContents.slice(0, 12).map((content, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        url: `${SITE_URL}/articles/${content.slug}`,
        name: content.title,
      })),
    },
  };

  const filterChips =
    isNewsSection && !filters.q ? (
      <HubFilterChips label="دسته‌بندی اخبار" items={newsCategoryChips} />
    ) : isKnowledgeSection && !filters.q ? (
      <div className="space-y-4">
        <HubFilterChips label="نوع محتوا" items={knowledgeTypeChips} />
        <HubFilterChips label="دسته‌بندی دانشنامه" items={knowledgeCategoryChips} />
      </div>
    ) : null;

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }}
      />

      <div className="relative min-h-screen overflow-hidden text-foreground">
        <div className="pointer-events-none absolute bottom-0 right-1/4 z-0 h-[400px] w-[400px] rounded-full bg-primary/5 blur-[130px]" />

        <div className="relative z-10 mx-auto w-full max-w-7xl px-4 py-10 md:py-14">
          <FadeIn>
            <HubHero
              newsCount={counts.news}
              knowledgeCount={counts.knowledge}
              newestDate={newestDate}
              q={filters.q}
              section={filters.section}
            />
            <HubTabs active={filters.section} counts={counts} q={filters.q} />

            {hasError ? (
              <ContentEmptyState
                title="دریافت مطالب ممکن نشد"
                description="ارتباط با سرور محتوا برقرار نشد. لطفاً دوباره تلاش کن."
                actions={[
                  { href: '/articles', label: 'تلاش دوباره', primary: true },
                  { href: '/', label: 'بازگشت به صفحه اصلی' },
                ]}
              />
            ) : filters.section === 'all' && isFilteredView ? (
              <section aria-labelledby="results-heading">
                <ResultsHeader
                  title={resultsTitle}
                  eyebrow={resultsEyebrow}
                  count={filterArticles(allContents, filters).length}
                  clearHref="/articles"
                />
                <ResultsGrid items={sortArticles(filterArticles(allContents, filters))} />
              </section>
            ) : filters.section === 'all' ? (
              <div className="space-y-12 md:space-y-14">
                <section aria-labelledby="news-section-heading">
                  <div id="news-section-heading">
                    <SectionHeading
                      title="آخرین اخبار بازار"
                      subtitle="خبرهای روز خودرو، قیمت و بازار"
                      href={buildArticlesHref({ section: 'news' })}
                      linkLabel="همه اخبار"
                      icon={Newspaper}
                    />
                  </div>

                  {newsAll.length === 0 ? (
                    <ContentEmptyState
                      title="هنوز خبری منتشر نشده"
                      description="در حال حاضر خبر تازه‌ای نداریم؛ می‌توانی از دانشنامه فنی شروع کنی."
                      actions={[
                        { href: '/articles?section=knowledge', label: 'رفتن به دانشنامه', primary: true },
                      ]}
                    />
                  ) : (
                    <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
                      {newsLead && (
                        <div className="lg:col-span-2">
                          <ContentCard content={newsLead} variant="featured" priority />
                        </div>
                      )}

                      <div className="glass self-start rounded-2xl p-2">
                        <div className="flex items-center justify-between px-3 pb-1 pt-2">
                          <p className="text-xs font-bold text-foreground">تازه‌ترین خبرها</p>
                          <Link
                            href={buildArticlesHref({ section: 'news' })}
                            className="text-[10px] text-primary transition-colors hover:text-foreground"
                          >
                            آرشیو
                          </Link>
                        </div>
                        {newsLatest.length > 0 ? (
                          newsLatest.map((content) => (
                            <ContentCompact key={content.id} content={content} />
                          ))
                        ) : (
                          <p className="px-3 py-8 text-center text-xs leading-6 text-muted-foreground">
                            خبر دیگری در آرشیو نیست.
                          </p>
                        )}

                        {knowledgePreview.length > 0 && (
                          <div className="mt-2 border-t border-border-subtle pt-1">
                            <div className="flex items-center justify-between px-3 pb-1 pt-2">
                              <p className="text-[11px] font-bold text-foreground">از دانشنامه</p>
                              <Link
                                href={buildArticlesHref({ section: 'knowledge' })}
                                className="text-[10px] text-primary transition-colors hover:text-foreground"
                              >
                                همه مطالب
                              </Link>
                            </div>
                            {knowledgePreview.slice(0, 2).map((content) => (
                              <ContentCompact key={content.id} content={content} />
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </section>

                {newsAll.length > 0 && (
                  <div className="flex justify-center">
                    <Link
                      href={buildArticlesHref({ section: 'news' })}
                      className="group inline-flex items-center gap-2.5 rounded-xl border border-primary/25 bg-primary/[0.06] px-5 py-3 text-sm font-bold text-foreground transition-all duration-300 hover:bg-primary/15 hover:text-primary"
                    >
                      <Newspaper className="h-4 w-4 text-primary" aria-hidden="true" />
                      مشاهده همه اخبار
                      <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-bold text-primary tabular-nums">
                        {toPersianNumber(newsAll.length)}
                      </span>
                      <ArrowLeft
                        className="h-4 w-4 transition-transform duration-300 group-hover:-translate-x-0.5"
                        aria-hidden="true"
                      />
                    </Link>
                  </div>
                )}

                <section aria-labelledby="knowledge-section-heading">
                  <div id="knowledge-section-heading">
                    <SectionHeading
                      title="دانشنامه فنی"
                      subtitle="راهنماها، آموزش‌ها و نکات نگهداری خودرو"
                      href={buildArticlesHref({ section: 'knowledge' })}
                      linkLabel="همه مطالب"
                      tone="amber"
                      icon={BookOpen}
                    />
                  </div>

                  {knowledgeCategories.length > 0 && (
                    <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
                      {knowledgeCategories.slice(0, 6).map((category) => (
                        <CategoryTile
                          key={category.slug}
                          category={category}
                          href={buildArticlesHref({ section: 'knowledge', category: category.slug })}
                        />
                      ))}
                    </div>
                  )}

                  {latestKnowledge.length === 0 ? (
                    <ContentEmptyState
                      title="هنوز مطلبی در دانشنامه نیست"
                      description="به‌زودی راهنماها و آموزش‌های تخصصی در این بخش منتشر می‌شود."
                      actions={[
                        { href: '/articles?section=news', label: 'خواندن اخبار', primary: true },
                      ]}
                    />
                  ) : (
                    <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
                      {latestKnowledge.map((content) => (
                        <ContentCard key={content.id} content={content} />
                      ))}
                    </div>
                  )}
                </section>

                <section aria-labelledby="discovery-heading" className="grid gap-5 lg:grid-cols-3">
                  <div id="discovery-heading" className="lg:col-span-2">
                    <SectionHeading
                      title="پربازدیدترین مطالب"
                      subtitle="بیشترین بازدید در اخبار و دانشنامه"
                      icon={Flame}
                      tone="amber"
                    />
                    <div className="glass rounded-2xl p-2">
                      {popular.length > 0 ? (
                        popular.map((content, index) => (
                          <ContentCompact key={content.id} content={content} index={index + 1} />
                        ))
                      ) : (
                        <p className="px-3 py-8 text-center text-xs text-muted-foreground">
                          داده‌ای برای نمایش نیست.
                        </p>
                      )}
                    </div>
                  </div>

                  {topTags.length > 0 && (
                    <div>
                      <SectionHeading title="موضوعات داغ" subtitle="فیلتر سریع بر اساس برچسب" icon={Tag} />
                      <div className="glass rounded-2xl p-4">
                        <div className="flex flex-wrap gap-2">
                          {topTags.map((tag) => (
                            <Link
                              key={tag.slug}
                              href={buildArticlesHref({ tag: tag.slug })}
                              className="rounded-full border border-border-subtle bg-surface/40 px-2.5 py-1.5 text-[11px] text-muted-foreground transition-colors hover:border-primary/25 hover:text-primary"
                            >
                              #{tag.label}
                            </Link>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
                </section>
              </div>
            ) : isNewsSection ? (
              <section aria-labelledby="news-archive-heading">
                <div id="news-archive-heading">
                  <SectionHeading
                    title="آخرین اخبار بازار"
                    subtitle={`${countLabel(focusedItems.length, 'خبر')} در آرشیو`}
                    icon={Newspaper}
                  />
                </div>
                {filterChips}
                {filters.q && (
                  <ResultsHeader
                    title={resultsTitle}
                    eyebrow="جستجو در اخبار"
                    count={focusedItems.length}
                    clearHref={buildArticlesHref({ section: 'news' })}
                  />
                )}
                {focusedItems.length === 0 ? (
                  <ContentEmptyState
                    title="خبری با این فیلتر پیدا نشد"
                    description="فیلترها را پاک کن یا همه اخبار را ببین."
                    actions={[
                      { href: '/articles?section=news', label: 'همه اخبار', primary: true },
                      { href: '/articles?section=knowledge', label: 'رفتن به دانشنامه' },
                    ]}
                  />
                ) : (
                  <div className="space-y-5">
                    {focusedLead && (
                      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
                        <div className="lg:col-span-2">
                          <ContentCard content={focusedLead} variant="featured" priority />
                        </div>
                        <div className="glass rounded-2xl p-4">
                          <p className="mb-2 text-xs font-bold text-foreground">راهنمای مرتبط</p>
                          {knowledgePreview.slice(0, 2).map((content) => (
                            <ContentCompact key={content.id} content={content} />
                          ))}
                          <Link
                            href={buildArticlesHref({ section: 'knowledge' })}
                            className="mt-3 inline-flex text-[11px] font-medium text-primary hover:text-foreground"
                          >
                            مشاهده دانشنامه
                          </Link>
                        </div>
                      </div>
                    )}
                    {focusedRest.length > 0 && (
                      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
                        {focusedRest.map((content) => (
                          <ContentCard key={content.id} content={content} />
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </section>
            ) : (
              <section aria-labelledby="knowledge-archive-heading">
                <div id="knowledge-archive-heading">
                  <SectionHeading
                    title="دانشنامه فنی"
                    subtitle={`${countLabel(focusedItems.length, 'مطلب')} در دانشنامه`}
                    icon={BookOpen}
                    tone="amber"
                  />
                </div>
                {filterChips}
                {filters.q && (
                  <ResultsHeader
                    title={resultsTitle}
                    eyebrow="جستجو در دانشنامه"
                    count={focusedItems.length}
                    clearHref={buildArticlesHref({ section: 'knowledge' })}
                  />
                )}

                {!activeFilters && knowledgeCategories.length > 0 && (
                  <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
                    {knowledgeCategories.slice(0, 6).map((category) => (
                      <CategoryTile
                        key={category.slug}
                        category={category}
                        href={buildArticlesHref({ section: 'knowledge', category: category.slug })}
                      />
                    ))}
                  </div>
                )}

                {focusedItems.length === 0 ? (
                  <ContentEmptyState
                    title="مطلبی با این فیلتر پیدا نشد"
                    description="فیلترها را پاک کن یا همه مطالب دانشنامه را ببین."
                    actions={[
                      { href: '/articles?section=knowledge', label: 'همه مطالب', primary: true },
                      { href: '/articles?section=news', label: 'خواندن اخبار' },
                    ]}
                  />
                ) : (
                  <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
                    {focusedItems.map((content) => (
                      <ContentCard key={content.id} content={content} />
                    ))}
                  </div>
                )}
              </section>
            )}

            {!hasError && isKnowledgeSection && newsPreview.length > 0 && (
              <section className="mt-12 border-t border-border-subtle pt-8" aria-labelledby="news-cross-heading">
                <div id="news-cross-heading">
                  <SectionHeading
                    title="از اخبار بازار"
                    subtitle="خبرهایی که شاید از دست داده باشی"
                    href={buildArticlesHref({ section: 'news' })}
                    linkLabel="همه اخبار"
                    icon={Newspaper}
                  />
                </div>
                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
                  {newsPreview.map((content) => (
                    <ContentCard key={content.id} content={content} />
                  ))}
                </div>
              </section>
            )}
          </FadeIn>
        </div>
      </div>
    </>
  );
}
