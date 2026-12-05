'use client';

import { usePathname, useRouter } from 'next/navigation';
import { Bookmark } from 'lucide-react';
import { useBookmarks, useRemoveBookmark, useSaveContent } from '@/hooks/useContents';
import { useIsAuthenticated } from '@/store/authStore';
import { toast } from '@/components/common/Toast';
import { cn } from '@/lib/utils';

export function BookmarkButton({ contentId }: { contentId: number }) {
  const isAuthenticated = useIsAuthenticated();
  const router = useRouter();
  const pathname = usePathname();
  const { data: bookmarks } = useBookmarks(isAuthenticated);
  const save = useSaveContent();
  const remove = useRemoveBookmark();
  const isSaved = Boolean(bookmarks?.some((content) => content.id === contentId));
  const isPending = save.isPending || remove.isPending;

  const handleClick = async (event: React.MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();

    if (!isAuthenticated) {
      router.push(`/login?redirect=${encodeURIComponent(pathname)}`);
      return;
    }

    try {
      if (isSaved) {
        await remove.mutateAsync(contentId);
        toast({ type: 'success', title: 'از ذخیره‌ها حذف شد' });
      } else {
        await save.mutateAsync(contentId);
        toast({ type: 'success', title: 'به ذخیره‌ها اضافه شد' });
      }
    } catch {
      // The shared API error handler already surfaces the failure.
    }
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={isPending}
      aria-pressed={isSaved}
      title={isSaved ? 'حذف از ذخیره‌ها' : 'ذخیره مطلب'}
      className={cn(
        'inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-[11px] font-medium transition-all disabled:opacity-50',
        isSaved
          ? 'border-primary/30 bg-primary/10 text-primary'
          : 'border-border-subtle bg-surface/40 text-foreground/75 hover:border-primary/25 hover:text-primary',
      )}
    >
      <Bookmark className={cn('h-3.5 w-3.5', isSaved && 'fill-current')} aria-hidden="true" />
      {isSaved ? 'ذخیره شده' : 'ذخیره'}
    </button>
  );
}
