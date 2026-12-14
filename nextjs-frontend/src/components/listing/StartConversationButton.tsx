'use client';

import { useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useIsAuthenticated } from '@/store/authStore';
import { useStartConversation } from '@/hooks/useChat';
import { toast } from '@/components/common/Toast';

interface Props {
  listingId: string | number;
  listingTitle: string;
  sellerName?: string | null;
  className?: string;
}

/**
 * The only buyer → seller entry point in the public listing page. Without it
 * the chat backend and /dashboard/messages are unreachable.
 */
export function StartConversationButton({ listingId, listingTitle, sellerName, className = '' }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const isAuthenticated = useIsAuthenticated();
  const startConversation = useStartConversation();
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState('');

  const handleOpen = () => {
    if (!isAuthenticated) {
      router.push(`/login?redirect=${encodeURIComponent(pathname || '/')}`);
      return;
    }
    setMessage(`سلام، درباره «${listingTitle}» سؤال داشتم.`);
    setOpen(true);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const body = message.trim();
    if (!body) return;
    try {
      const conversation = await startConversation.mutateAsync({ listing_id: Number(listingId), message: body });
      setOpen(false);
      toast({ type: 'success', title: 'پیام شما ارسال شد' });
      router.push(`/dashboard/messages/${conversation.id}`);
    } catch {
      // The mutation's onError handles phone verification / auth redirects.
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleOpen}
        className={`btn btn-primary w-full ${className}`}
      >
        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z" />
        </svg>
        ارسال پیام به فروشنده
      </button>

      {open && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-4">
          <button
            type="button"
            aria-label="بستن"
            className="fixed inset-0 bg-overlay/80 backdrop-blur-sm"
            onClick={() => setOpen(false)}
          />
          <form
            onSubmit={handleSubmit}
            className="relative z-10 w-full max-w-md glass-strong rounded-3xl p-6 border border-border-subtle shadow-card space-y-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="start-conversation-title"
          >
            <div>
              <h3 id="start-conversation-title" className="text-lg font-bold text-foreground">ارسال پیام</h3>
              <p className="mt-1 text-xs text-muted-foreground">
                {sellerName ? `به ${sellerName}` : 'به فروشنده'} درباره «{listingTitle}»
              </p>
            </div>
            <textarea
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              rows={4}
              maxLength={2000}
              autoFocus
              className="w-full rounded-2xl border border-border bg-surface-2 px-4 py-3 text-sm text-foreground outline-none focus:border-primary"
              placeholder="پیام خود را بنویسید…"
              required
            />
            <div className="flex gap-2">
              <button type="button" onClick={() => setOpen(false)} className="flex-1 btn btn-ghost">
                انصراف
              </button>
              <button
                type="submit"
                disabled={startConversation.isPending || message.trim().length === 0}
                className="flex-1 btn btn-primary disabled:opacity-50"
              >
                {startConversation.isPending ? 'در حال ارسال…' : 'ارسال پیام'}
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
