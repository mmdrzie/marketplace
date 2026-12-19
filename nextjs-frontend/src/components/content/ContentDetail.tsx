import Link from 'next/link';
import { Pin } from 'lucide-react';
import { SanitizedHtml } from '@/components/common/SanitizedHtml';
import type { Content } from '@/types/content';
import { buildArticlesHref, getArticleFamily } from '@/lib/contentHub';
import { prepareArticleHtml } from '@/lib/articleHtml';
import { formatDate, toPersianNumber } from '@/lib/utils';
import { ArticleCover } from './ArticleCover';
import { ArticleToc } from './ArticleToc';
import { BookmarkButton } from './BookmarkButton';
import { DifficultyBadge, ContentTypeBadge } from './ContentTypeBadge';
import { ShareButton } from '@/components/listing/ShareButton';

export function ContentDetail({ content }: { content: Content }) {
  const { html, toc } = prepareArticleHtml(content.body);
  const family = getArticleFamily(content);
  const authorName = content.author?.name || 'تحریریه تیم دیسیژن';
  const publishedAt = content.publishedAt ? formatDate(content.publishedAt) : null;
  const updatedAt =
    content.updatedAt &&
    content.publishedAt &&
    new Date(content.updatedAt).getTime() - new Date(content.publishedAt).getTime() >
      24 * 60 * 60 * 1000
      ? formatDate(content.updatedAt)
      : null;

  return (
    <article className="relative mx-auto max-w-5xl px-4 py-8 md:py-12">
      <div className="mb-4 flex flex-wrap items-center gap-2.5">
        <ContentTypeBadge type={content.contentType} />
        <DifficultyBadge difficulty={content.difficulty} />
        {content.isPinned && (
          <span className="inline-flex items-center gap-1 rounded-full border border-amber/25 bg-amber/10 px-2.5 py-1 text-[11px] font-bold text-foreground">
            <Pin className="h-3 w-3 text-amber" aria-hidden="true" />
            پیشنهاد تحریریه
          </span>
        )}
        {publishedAt && (
          <time dateTime={content.publishedAt ?? undefined} className="text-[11px] text-foreground/75 tabular-nums">
            {publishedAt}
          </time>
        )}
        <span className="h-1 w-1 rounded-full bg-border" aria-hidden="true" />
        <span className="text-[11px] text-foreground/75">
          {toPersianNumber(content.readingTime)} دقیقه مطالعه
        </span>
        {updatedAt && (
          <>
            <span className="h-1 w-1 rounded-full bg-border" aria-hidden="true" />
            <span className="text-[11px] text-foreground/75">به‌روزرسانی: {updatedAt}</span>
          </>
        )}
      </div>

      <h1 className="mb-5 text-3xl font-bold leading-[1.35] text-foreground md:text-5xl">
        {content.title}
      </h1>

      {content.excerpt && (
        <p className="mb-8 border-r-2 border-primary/50 pr-4 text-base leading-8 text-foreground/75 md:text-lg md:leading-9">
          {content.excerpt}
        </p>
      )}

      <div className="mb-8 flex flex-wrap items-center justify-between gap-4 border-b border-border pb-6">
        <div className="flex items-center gap-3">
          <div className="chrome-surface flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground">
            {authorName.charAt(0)}
          </div>
          <div>
            <p className="text-sm font-bold text-foreground">{authorName}</p>
            <p className="text-[11px] text-foreground/75">تحریریه تیم دیسیژن</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ShareButton title={content.title} url={`/articles/${content.slug}`} />
          <BookmarkButton contentId={content.id} />
        </div>
      </div>

      {content.coverImage && (
        <div className="relative mb-8 aspect-[16/8] overflow-hidden rounded-2xl border border-border-subtle md:aspect-[16/6]">
          <ArticleCover
            content={content}
            priority
            sizes="(max-width: 768px) 100vw, 1024px"
          />
        </div>
      )}

      {toc.length >= 2 && (
        <details className="glass mb-8 rounded-2xl p-4 lg:hidden">
          <summary className="cursor-pointer text-xs font-bold text-foreground">فهرست مطالب</summary>
          <div className="mt-3 space-y-1">
            {toc.map((item) => (
              <a
                key={item.id}
                href={`#${item.id}`}
                className="block border-r border-border-subtle pr-3 text-[11px] leading-6 text-foreground/75 hover:text-primary"
              >
                {item.text}
              </a>
            ))}
          </div>
        </details>
      )}

      <div className="flex gap-8">
        {toc.length >= 2 && <ArticleToc items={toc} />}

        <div className="min-w-0 flex-1">
          <SanitizedHtml
            html={html}
            className="text-foreground
              [&_p]:mb-5 [&_p]:text-[15px] [&_p]:leading-8 [&_p]:text-foreground/75 md:[&_p]:text-base
              [&_h2]:mb-3 [&_h2]:mt-10 [&_h2]:scroll-mt-28 [&_h2]:text-xl [&_h2]:font-bold [&_h2]:text-foreground md:[&_h2]:text-2xl
              [&_h3]:mb-2 [&_h3]:mt-7 [&_h3]:scroll-mt-28 [&_h3]:text-lg [&_h3]:font-bold [&_h3]:text-foreground
              [&_h4]:mb-2 [&_h4]:mt-6 [&_h4]:text-base [&_h4]:font-bold [&_h4]:text-foreground
              [&_a]:text-primary [&_a]:underline [&_a]:underline-offset-4 hover:[&_a]:text-foreground
              [&_strong]:font-bold [&_strong]:text-foreground
              [&_ul]:mb-5 [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pr-6 [&_ul]:text-foreground/75
              [&_ol]:mb-5 [&_ol]:list-decimal [&_ol]:space-y-2 [&_ol]:pr-6 [&_ol]:text-foreground/75
              [&_li]:leading-8
              [&_blockquote]:my-6 [&_blockquote]:border-r-2 [&_blockquote]:border-primary/50 [&_blockquote]:pr-4 [&_blockquote]:text-foreground/75 [&_blockquote]:italic
              [&_img]:my-6 [&_img]:h-auto [&_img]:w-full [&_img]:rounded-2xl [&_img]:border [&_img]:border-border-subtle
              [&_figure]:my-6 [&_figcaption]:mt-2 [&_figcaption]:text-center [&_figcaption]:text-[11px] [&_figcaption]:text-muted-foreground
              [&_table]:my-6 [&_table]:w-full [&_table]:border-collapse [&_table]:text-sm
              [&_th]:border [&_th]:border-border-subtle [&_th]:bg-surface-2/50 [&_th]:p-2 [&_th]:text-right [&_th]:font-bold
              [&_td]:border [&_td]:border-border-subtle [&_td]:p-2
              [&_hr]:my-8 [&_hr]:border-border-subtle
              [&_code]:rounded [&_code]:bg-surface-2 [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:text-[0.85em]"
          />
        </div>
      </div>

      {content.tags.length > 0 && (
        <div className="mt-10 border-t border-border-subtle pt-6">
          <p className="mb-3 text-[11px] font-bold text-muted-foreground">موضوعات این مطلب</p>
          <div className="flex flex-wrap gap-2">
            {content.tags.map((tag) => (
              <Link
                key={tag.slug}
                href={buildArticlesHref({ tag: tag.slug })}
                className="rounded-full border border-border-subtle bg-surface/40 px-3 py-1.5 text-[11px] text-foreground/75 transition-colors hover:border-primary/25 hover:text-primary"
              >
                #{tag.label}
              </Link>
            ))}
          </div>
        </div>
      )}

      <div className="glass mt-10 flex flex-col gap-4 rounded-2xl p-5 sm:flex-row sm:items-center">
        <div className="chrome-surface flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primary text-base font-bold text-primary-foreground">
          {authorName.charAt(0)}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-foreground">{authorName}</p>
          <p className="mt-1 text-xs leading-6 text-foreground/75">
            {family === 'news'
              ? 'تحریریه تیم دیسیژن؛ پیگیری اخبار بازار خودرو و ماشین‌آلات.'
              : 'تحریریه تیم دیسیژن؛ تولید راهنماها و آموزش‌های تخصصی خودرو.'}
          </p>
        </div>
        <Link
          href={buildArticlesHref({ section: family })}
          className="btn btn-glass shrink-0 rounded-xl text-xs"
        >
          مطالب بیشتر
        </Link>
      </div>
    </article>
  );
}
