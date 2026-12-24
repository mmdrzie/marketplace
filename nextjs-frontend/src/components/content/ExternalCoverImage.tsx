'use client';

import { useState } from 'react';
import { cn } from '@/lib/utils';

interface ExternalCoverImageProps {
  src: string;
  alt: string;
  priority?: boolean;
  className?: string;
}

/**
 * Hotlinks an external news image without downloading or storing it.
 * Falls back to the generated cover underneath when the source blocks or
 * breaks the image URL.
 */
export function ExternalCoverImage({ src, alt, priority = false, className }: ExternalCoverImageProps) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) return null;

  return (
    // eslint-disable-next-line @next/next/no-img-element -- external news images are hotlinked on purpose
    <img
      src={src}
      alt={alt}
      loading={priority ? 'eager' : 'lazy'}
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={cn(
        'absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]',
        className,
      )}
    />
  );
}
