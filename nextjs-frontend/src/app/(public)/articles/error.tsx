'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { RotateCcw } from 'lucide-react';

export default function ArticlesError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('[articles]', error);
  }, [error]);

  return (
    <div className="flex min-h-[60vh] items-center justify-center px-4 py-16">
      <div className="glass w-full max-w-lg rounded-3xl border border-border-subtle p-8 text-center">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-amber/25 bg-amber/10 text-amber">
          <RotateCcw className="h-6 w-6" aria-hidden="true" />
        </div>
        <h1 className="text-xl font-bold text-foreground">مشکلی در نمایش مطالب پیش آمد</h1>
        <p className="mt-2 text-sm leading-7 text-muted-foreground">
          ارتباط با سرور محتوا برقرار نشد. می‌توانی دوباره تلاش کنی یا به صفحه اصلی برگردی.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
          <button type="button" onClick={reset} className="btn btn-primary rounded-xl">
            تلاش دوباره
          </button>
          <Link href="/" className="btn btn-glass rounded-xl">
            صفحه اصلی
          </Link>
        </div>
      </div>
    </div>
  );
}
