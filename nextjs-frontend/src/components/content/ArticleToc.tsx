'use client';

import { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';
import type { TocItem } from '@/lib/articleHtml';

export function ArticleToc({ items }: { items: TocItem[] }) {
  const [activeId, setActiveId] = useState<string | null>(null);

  useEffect(() => {
    const headings = items
      .map((item) => document.getElementById(item.id))
      .filter((element): element is HTMLElement => Boolean(element));

    if (headings.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);

        if (visible[0]?.target.id) setActiveId(visible[0].target.id);
      },
      { rootMargin: '-96px 0px -65% 0px', threshold: [0, 1] },
    );

    headings.forEach((heading) => observer.observe(heading));
    return () => observer.disconnect();
  }, [items]);

  if (items.length === 0) return null;

  return (
    <nav className="hidden w-56 shrink-0 lg:block" aria-label="فهرست مطالب">
      <div className="sticky top-24">
        <p className="mb-3 text-[11px] font-bold uppercase tracking-widest text-muted-foreground">
          فهرست مطالب
        </p>
        <div className="space-y-1">
          {items.map((item) => {
            const isActive = activeId === item.id;
            return (
              <a
                key={item.id}
                href={`#${item.id}`}
                onClick={() => setActiveId(item.id)}
                className={cn(
                  'block border-r-2 py-1 text-[11px] leading-6 transition-colors',
                  item.level === 3 ? 'pr-5' : item.level === 4 ? 'pr-7' : 'pr-3',
                  isActive
                    ? 'border-primary font-medium text-primary'
                    : 'border-transparent text-foreground/75 hover:border-border hover:text-foreground',
                )}
              >
                {item.text}
              </a>
            );
          })}
        </div>
      </div>
    </nav>
  );
}
