'use client';

import { memo } from 'react';
import { ICON_PATHS } from '@/lib/icons';
import { cn } from '@/lib/utils';
import { useCompareStore } from '@/store/compareStore';
import { toast } from '@/components/common/Toast';
import type { Listing } from '@/types';

export const CompareButton = memo(function CompareButton({
  listing,
  size = 'md',
  className,
}: {
  listing: Listing;
  size?: 'sm' | 'md';
  className?: string;
}) {
  const addItem = useCompareStore((s) => s.addItem);
  const removeItem = useCompareStore((s) => s.removeItem);
  const isInCompare = useCompareStore((s) => s.hasItem(listing.id));

  const toggle = (event: React.MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    if (isInCompare) {
      removeItem(listing.id);
      toast({ type: 'info', title: 'از مقایسه حذف شد', message: listing.title });
    } else if (useCompareStore.getState().items.length >= 4) {
      toast({ type: 'warning', title: 'حداکثر ۴ مورد', message: 'برای مقایسه موارد بیشتری حذف کنید' });
    } else {
      addItem(listing);
      toast({ type: 'success', title: 'به مقایسه اضافه شد', message: listing.title });
    }
  };

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={isInCompare ? 'حذف از مقایسه' : 'افزودن به مقایسه'}
      aria-pressed={isInCompare}
      title={isInCompare ? 'حذف از مقایسه' : 'افزودن به مقایسه'}
      className={cn(
        'flex items-center justify-center rounded-full border transition-all duration-300',
        size === 'sm' ? 'h-9 w-9' : 'h-11 w-11',
        isInCompare
          ? 'border-primary/30 bg-primary/10 text-primary'
          : 'border-transparent text-muted-foreground hover:border-primary/20 hover:bg-primary/10 hover:text-primary',
        className,
      )}
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        className={size === 'sm' ? 'h-3.5 w-3.5' : 'h-4 w-4'}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d={ICON_PATHS.compare} />
      </svg>
    </button>
  );
});
