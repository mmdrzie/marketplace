import Link from 'next/link';
import type { Content } from '@/types/content';
import { contentTypeThemeColor } from '@/types/content';
import { getContentHref } from '@/lib/contentHub';
import { cn, formatDate, toPersianNumber } from '@/lib/utils';
import { ArticleCover } from './ArticleCover';

interface ContentCompactProps {
  content: Content;
  index?: number;
  showType?: boolean;
  className?: string;
}

export function ContentCompact({
  content,
  index,
  showType = true,
  className,
}: ContentCompactProps) {
  const typeColor = contentTypeThemeColor(content.contentType.slug);
  const date = content.publishedAt ? formatDate(content.publishedAt) : null;

  return (
    <Link
      href={getContentHref(content)}
      className={cn(
        'group flex items-center gap-3 border-b border-border-subtle px-2 py-3 transition-colors last:border-0 hover:bg-surface-2/40',
        className,
      )}
    >
      {typeof index === 'number' && (
        <span className="w-5 shrink-0 text-center text-[11px] font-bold tabular-nums text-foreground/75">
          {toPersianNumber(index)}
        </span>
      )}

      <span className="relative h-14 w-20 shrink-0 overflow-hidden rounded-xl border border-border-subtle">
        <ArticleCover
          content={content}
          variant="thumb"
          sizes="80px"
        />
      </span>

      <span className="min-w-0 flex-1">
        <span className="mb-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-foreground/75">
          {showType && (
            <span className="inline-flex items-center gap-1 font-medium text-foreground/80">
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: typeColor }}
                aria-hidden="true"
              />
              {content.contentType.label}
            </span>
          )}
          {showType && date && <span className="h-1 w-1 rounded-full bg-border" aria-hidden="true" />}
          {date && (
            <time dateTime={content.publishedAt ?? undefined} className="tabular-nums">
              {date}
            </time>
          )}
        </span>
        <span className="block text-[13px] font-semibold leading-6 text-foreground transition-colors group-hover:text-primary line-clamp-2">
          {content.title}
        </span>
      </span>
    </Link>
  );
}
