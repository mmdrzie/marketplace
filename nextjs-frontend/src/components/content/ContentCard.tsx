import Link from 'next/link';
import { ArrowLeft, Clock, Pin } from 'lucide-react';
import type { Content } from '@/types/content';
import { contentTypeThemeColor, difficultyThemeColor } from '@/types/content';
import { getContentHref } from '@/lib/contentHub';
import { cn, formatDate, toPersianNumber } from '@/lib/utils';
import { ArticleCover } from './ArticleCover';

const DIFFICULTY_LABELS: Record<string, string> = {
  beginner: 'مبتدی',
  intermediate: 'متوسط',
  expert: 'پیشرفته',
};

export type ContentCardVariant = 'standard' | 'featured';

interface ContentCardProps {
  content: Content;
  accent?: string;
  variant?: ContentCardVariant;
  priority?: boolean;
  className?: string;
}

export function ContentCard({
  content,
  accent,
  variant = 'standard',
  priority = false,
  className,
}: ContentCardProps) {
  const type = content.contentType;
  const typeColor = accent ?? contentTypeThemeColor(type.slug);
  const isFeatured = variant === 'featured';
  const date = content.publishedAt ? formatDate(content.publishedAt) : null;
  const difficultyColor = content.difficulty
    ? difficultyThemeColor(content.difficulty)
    : null;
  const showDifficulty = Boolean(difficultyColor) && type.slug !== 'news';
  const titleId = `content-title-${content.id}`;
  const badgeLabel = content.category?.title ?? type.label;

  return (
    <article className={cn('glass-3d group h-full', className)}>
      <div className="glass-3d__inner">
        <div className="glass-3d__spotlight" />
        <div className="glass-3d__content">
          <Link
            href={getContentHref(content)}
            className="flex h-full flex-col"
            aria-labelledby={titleId}
          >
            <div
              className={cn(
                'relative overflow-hidden border-b border-border-subtle',
                isFeatured ? 'aspect-[16/10]' : 'aspect-[16/9]',
              )}
            >
              <ArticleCover
                content={content}
                variant={isFeatured ? 'featured' : 'card'}
                priority={priority}
                sizes={
                  isFeatured
                    ? '(max-width: 768px) 100vw, (max-width: 1280px) 66vw, 820px'
                    : '(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 360px'
                }
              />

              <span className="absolute inset-x-0 top-0 z-10 h-[2px] bg-gradient-to-l from-transparent via-primary/0 to-transparent transition-all duration-500 group-hover:via-primary/70" />

              <div className="absolute right-3 top-3 z-10 flex items-center gap-1.5">
                <span
                  className="inline-flex max-w-[180px] items-center gap-1.5 truncate rounded-full border px-2.5 py-1 text-[11px] font-bold text-foreground backdrop-blur-md"
                  style={{
                    backgroundColor: `color-mix(in srgb, ${typeColor} 16%, var(--color-background))`,
                    borderColor: `color-mix(in srgb, ${typeColor} 34%, transparent)`,
                  }}
                  title={badgeLabel}
                >
                  <span
                    className="h-1.5 w-1.5 shrink-0 rounded-full"
                    style={{ backgroundColor: typeColor }}
                    aria-hidden="true"
                  />
                  <span className="truncate">{badgeLabel}</span>
                </span>
                {content.isPinned && (
                  <span
                    className="flex h-6 w-6 items-center justify-center rounded-full border border-amber/30 bg-background/80 text-amber backdrop-blur-md"
                    title="پیشنهاد تحریریه"
                    aria-label="پیشنهاد تحریریه"
                  >
                    <Pin className="h-3 w-3" />
                  </span>
                )}
              </div>
            </div>

            <div
              className={cn(
                'flex flex-1 flex-col',
                isFeatured ? 'p-5 md:p-7' : 'p-4 md:p-5',
              )}
            >
              <div className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-foreground/75">
                {date && (
                  <time dateTime={content.publishedAt ?? undefined} className="tabular-nums">
                    {date}
                  </time>
                )}
                {showDifficulty && content.difficulty && (
                  <span
                    className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium text-foreground/80"
                    style={{
                      borderColor: `color-mix(in srgb, ${difficultyColor} 24%, transparent)`,
                      backgroundColor: `color-mix(in srgb, ${difficultyColor} 8%, transparent)`,
                    }}
                  >
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{ backgroundColor: difficultyColor ?? undefined }}
                      aria-hidden="true"
                    />
                    {DIFFICULTY_LABELS[content.difficulty] ?? content.difficulty}
                  </span>
                )}
              </div>

              <h3
                id={titleId}
                className={cn(
                  'font-bold leading-7 text-foreground transition-colors duration-300 group-hover:text-primary line-clamp-2',
                  isFeatured ? 'text-2xl leading-10 md:text-[28px]' : 'text-[15px] md:text-base',
                )}
              >
                {content.title}
              </h3>

              {content.excerpt && (
                <p
                  className={cn(
                    'mt-2 text-foreground/75',
                    isFeatured
                      ? 'text-sm leading-7 line-clamp-3 md:text-[15px]'
                      : 'text-[13px] leading-6 line-clamp-2',
                  )}
                >
                  {content.excerpt}
                </p>
              )}

              <div className="mt-auto flex items-center justify-between gap-3 pt-4">
                <div className="flex min-w-0 items-center gap-2 text-[11px] text-foreground/75">
                  <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="whitespace-nowrap tabular-nums">
                    {toPersianNumber(content.readingTime)} دقیقه
                  </span>
                  {isFeatured && content.author && (
                    <>
                      <span className="h-1 w-1 rounded-full bg-border" aria-hidden="true" />
                      <span className="truncate">{content.author.name}</span>
                    </>
                  )}
                </div>

                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-border-subtle text-muted-foreground transition-all duration-300 group-hover:border-primary/40 group-hover:bg-primary/10 group-hover:text-primary">
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
              </div>
            </div>
          </Link>
        </div>
      </div>
    </article>
  );
}
