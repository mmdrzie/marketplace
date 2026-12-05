'use client';

import { toast } from '@/components/common/Toast';

export function ShareButton({ title, url, className }: { title: string; url?: string; className?: string }) {
  const handleShare = async (event: React.MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    const shareUrl = url ? `${window.location.origin}${url}` : window.location.href;

    if (navigator.share) {
      try {
        await navigator.share({ title, url: shareUrl });
      } catch {
        // The user cancelled the native share sheet.
      }
      return;
    }

    try {
      await navigator.clipboard.writeText(shareUrl);
      toast({ type: 'success', title: 'لینک کپی شد' });
    } catch {
      toast({ type: 'error', title: 'کپی لینک ممکن نشد' });
    }
  };

  return (
    <button
      type="button"
      onClick={handleShare}
      className={`flex items-center justify-center gap-2 rounded-xl border border-border-subtle bg-surface/40 px-3 py-2 text-[11px] font-medium text-foreground/75 transition-all hover:border-primary/25 hover:text-primary ${className || ''}`}
      title="اشتراک‌گذاری"
      aria-label="اشتراک‌گذاری مطلب"
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        className="h-3.5 w-3.5"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <circle cx="18" cy="5" r="3" />
        <circle cx="6" cy="12" r="3" />
        <circle cx="18" cy="19" r="3" />
        <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
        <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
      </svg>
      اشتراک
    </button>
  );
}
