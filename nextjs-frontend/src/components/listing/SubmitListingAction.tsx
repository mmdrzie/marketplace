'use client';

import { Send } from 'lucide-react';
import { useSubmitListing } from '@/hooks/useListings';
import { toast } from '@/components/common/Toast';

/** Owner-only action for a draft that was created before auto-submit existed. */
export function SubmitListingAction({ listingId }: { listingId: number | string }) {
  const submit = useSubmitListing();

  return (
    <button
      type="button"
      onClick={async (event) => {
        event.preventDefault();
        event.stopPropagation();
        try {
          await submit.mutateAsync(String(listingId));
          toast({ type: 'success', title: 'ارسال شد', message: 'آگهی برای بررسی کارشناسان ارسال شد.' });
        } catch {
          toast({ type: 'error', title: 'خطا', message: 'ارسال آگهی انجام نشد؛ دوباره تلاش کنید.' });
        }
      }}
      disabled={submit.isPending}
      className="inline-flex items-center gap-1 rounded-lg border border-primary/30 bg-primary/10 px-2.5 py-1 text-[10px] font-bold text-primary transition-colors hover:bg-primary/20 disabled:opacity-50"
    >
      <Send className="h-3 w-3" />
      {submit.isPending ? 'در حال ارسال...' : 'ارسال برای تأیید'}
    </button>
  );
}
