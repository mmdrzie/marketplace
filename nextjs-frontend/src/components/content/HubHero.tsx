import Link from 'next/link';
import { BookOpen, Newspaper, Search, X } from 'lucide-react';
import { buildArticlesHref, type HubSection } from '@/lib/contentHub';
import { formatDate, toPersianNumber } from '@/lib/utils';

interface HubHeroProps {
  newsCount: number;
  knowledgeCount: number;
  newestDate: string | null;
  q?: string;
  section?: HubSection;
}

export function HubHero({ newsCount, knowledgeCount, newestDate, q, section = 'all' }: HubHeroProps) {
  return (
    <header className="relative mb-8 text-center md:mb-10">
      <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-border bg-surface/40 px-4 py-1.5 text-[11px] text-muted-foreground backdrop-blur-sm">
        <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-hidden="true" />
        مرکز محتوای تیم دیسیژن
        <span className="h-1.5 w-1.5 rounded-full bg-amber" aria-hidden="true" />
      </div>

      <h1 className="text-3xl font-bold leading-tight text-foreground md:text-4xl lg:text-5xl">
        اخبار و دانش
      </h1>

      <p className="mx-auto mt-3 max-w-2xl text-sm leading-7 text-muted-foreground md:text-base md:leading-8">
        از تازه‌ترین خبرهای بازار خودرو و ماشین‌آلات تا راهنماهای تخصصی، آموزش و نکات
        نگهداری؛ همه در یک‌جا.
      </p>

      <div className="mt-4 flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 text-[11px] text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <Newspaper className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
          {toPersianNumber(newsCount)} خبر تازه
        </span>
        <span className="h-1 w-1 rounded-full bg-border" aria-hidden="true" />
        <span className="inline-flex items-center gap-1.5">
          <BookOpen className="h-3.5 w-3.5 text-amber" aria-hidden="true" />
          {toPersianNumber(knowledgeCount)} راهنمای فنی
        </span>
        {newestDate && (
          <>
            <span className="h-1 w-1 rounded-full bg-border" aria-hidden="true" />
            <span className="tabular-nums">آخرین به‌روزرسانی: {formatDate(newestDate)}</span>
          </>
        )}
      </div>

      <form action="/articles" method="get" className="mx-auto mt-6 max-w-xl">
        <div className="glass flex items-center gap-1.5 rounded-2xl p-1.5">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Search className="h-4 w-4" aria-hidden="true" />
          </span>
          <input
            type="search"
            name="q"
            defaultValue={q ?? ''}
            placeholder="جستجو در اخبار و دانشنامه..."
            aria-label="جستجو در اخبار و دانشنامه"
            className="min-w-0 flex-1 bg-transparent px-1 text-sm text-foreground outline-none placeholder:text-muted-foreground"
          />
          {q && (
            <Link
              href={buildArticlesHref({ section })}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-surface-2/60 hover:text-foreground"
              aria-label="پاک کردن جستجو"
              title="پاک کردن جستجو"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </Link>
          )}
          <button type="submit" className="btn btn-primary h-10 shrink-0 rounded-xl px-4 text-xs">
            جستجو
          </button>
        </div>
      </form>
    </header>
  );
}
