import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import type { CategoryWithCount } from '@/lib/contentHub';
import { toPersianNumber } from '@/lib/utils';
import { CategoryIcon } from './CategoryIcon';

interface CategoryTileProps {
  category: CategoryWithCount;
  href: string;
}

export function CategoryTile({ category, href }: CategoryTileProps) {
  return (
    <Link
      href={href}
      className="glass group flex items-center gap-3 rounded-2xl p-4 transition-all duration-300 hover:border-primary/30 hover:bg-surface-2/40"
    >
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-primary/10 bg-primary/10 text-primary">
        <CategoryIcon slug={category.slug} className="h-5 w-5" />
      </span>

      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] font-bold text-foreground transition-colors group-hover:text-primary">
          {category.title}
        </span>
        <span className="mt-0.5 block text-[11px] text-foreground/75">
          {toPersianNumber(category.count)} مطلب
        </span>
      </span>

      <ArrowLeft
        className="h-3.5 w-3.5 shrink-0 text-muted-foreground transition-all duration-300 group-hover:-translate-x-0.5 group-hover:text-primary"
        aria-hidden="true"
      />
    </Link>
  );
}
