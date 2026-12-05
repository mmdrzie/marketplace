import Link from 'next/link';
import { FileQuestion } from 'lucide-react';

export default function ArticleNotFound() {
  return (
    <div className="relative flex min-h-[70vh] items-center justify-center overflow-hidden px-4 py-16">
      <div className="pointer-events-none absolute bottom-0 right-1/4 h-[400px] w-[400px] rounded-full bg-primary/5 blur-[130px]" />

      <div className="glass relative z-10 w-full max-w-lg rounded-3xl p-8 text-center">
        <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl border border-border-subtle bg-surface-2/50 text-primary">
          <FileQuestion className="h-8 w-8" aria-hidden="true" />
        </div>
        <h1 className="text-xl font-bold text-foreground">مطلب یافت نشد</h1>
        <p className="mt-2 text-sm leading-7 text-foreground/75">
          این مطلب وجود ندارد، حذف شده یا آدرس آن تغییر کرده است.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
          <Link href="/articles" className="btn btn-primary rounded-xl">
            اخبار و دانش
          </Link>
          <Link href="/" className="btn btn-glass rounded-xl">
            صفحه اصلی
          </Link>
        </div>
      </div>
    </div>
  );
}
