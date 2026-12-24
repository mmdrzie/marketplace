import Image from 'next/image';
import { contentTypeThemeColor } from '@/types/content';
import type { Content } from '@/types/content';
import { CategoryIcon } from './CategoryIcon';
import { ContentTypeIcon } from './ContentTypeIcon';
import { ExternalCoverImage } from './ExternalCoverImage';

type CoverVariant = 'featured' | 'card' | 'thumb';

interface ArticleCoverProps {
  content: Content;
  variant?: CoverVariant;
  priority?: boolean;
  sizes?: string;
}

export function ArticleCover({
  content,
  variant = 'card',
  priority = false,
  sizes = '(max-width: 768px) 100vw, (max-width: 1280px) 50vw, 640px',
}: ArticleCoverProps) {
  const isExternalNewsCover = Boolean(content.coverImage) && content.contentType.slug === 'news';

  if (content.coverImage && !isExternalNewsCover) {
    return (
      <Image
        src={content.coverImage}
        alt={content.title}
        fill
        sizes={sizes}
        priority={priority}
        className="object-cover transition-transform duration-500 group-hover:scale-[1.03]"
      />
    );
  }

  const color = contentTypeThemeColor(content.contentType.slug);
  const label = content.contentType.label;
  const isThumb = variant === 'thumb';
  const isFeatured = variant === 'featured';

  return (
    <div
      className="absolute inset-0 overflow-hidden"
      style={{
        background: `linear-gradient(140deg, color-mix(in srgb, ${color} ${isFeatured ? 36 : 30}%, var(--color-surface-1)) 0%, color-mix(in srgb, ${color} 12%, var(--color-background)) 55%, color-mix(in srgb, ${color} 24%, var(--color-surface-2)) 100%)`,
      }}
      aria-hidden="true"
    >
      <div
        className="absolute inset-0 opacity-50"
        style={{
          backgroundImage:
            'radial-gradient(circle, color-mix(in srgb, var(--color-foreground) 26%, transparent) 1px, transparent 1px)',
          backgroundSize: isThumb ? '14px 14px' : isFeatured ? '28px 28px' : '22px 22px',
        }}
      />

      {!isThumb && (
        <>
          <span
            className="absolute -right-14 -top-14 h-44 w-44 rounded-full border opacity-30"
            style={{ borderColor: color }}
          />
          <span
            className="absolute -bottom-16 -left-14 h-56 w-56 rounded-full border opacity-20"
            style={{ borderColor: color }}
          />
          <span
            className="absolute -bottom-12 -left-12 h-44 w-44 rounded-full blur-3xl"
            style={{ backgroundColor: color, opacity: 0.28 }}
          />
          <span
            className={`absolute bottom-2 left-4 max-w-[82%] truncate font-black leading-none ${
              isFeatured
                ? 'text-[76px] md:text-[112px]'
                : 'text-[42px] md:text-[58px]'
            }`}
            style={{ color, opacity: 0.2 }}
          >
            {label}
          </span>
        </>
      )}

      <div className="absolute inset-0 flex items-center justify-center">
        <span
          className={
            isThumb
              ? 'flex h-8 w-8 items-center justify-center rounded-xl border'
              : isFeatured
                ? 'flex h-20 w-20 items-center justify-center rounded-3xl border backdrop-blur-sm'
                : 'flex h-14 w-14 items-center justify-center rounded-2xl border backdrop-blur-sm'
          }
          style={{
            backgroundColor: `color-mix(in srgb, ${color} 18%, transparent)`,
            borderColor: `color-mix(in srgb, ${color} 40%, transparent)`,
            color,
            boxShadow: `0 12px 40px -18px ${color}`,
          }}
        >
          {content.category ? (
            <CategoryIcon
              slug={content.category.slug}
              className={isThumb ? 'h-4 w-4' : isFeatured ? 'h-9 w-9' : 'h-6 w-6'}
            />
          ) : (
            <ContentTypeIcon
              slug={content.contentType.slug}
              className={isThumb ? 'h-4 w-4' : isFeatured ? 'h-9 w-9' : 'h-6 w-6'}
            />
          )}
        </span>
      </div>

      {isExternalNewsCover && content.coverImage && (
        <ExternalCoverImage src={content.coverImage} alt={content.title} priority={priority} />
      )}
    </div>
  );
}
