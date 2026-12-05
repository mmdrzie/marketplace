'use client';

import { Activity, BarChart3, Eye, TrendingDown, Users } from 'lucide-react';
import { cn } from '@/lib/utils';

interface SearchMarketPulseProps {
  results: number;
  loadedResults: number;
  sellers: number;
  averageLabel: string;
  lowestLabel: string;
  views: number;
  className?: string;
}

export function SearchMarketPulse({
  results,
  loadedResults,
  sellers,
  averageLabel,
  lowestLabel,
  views,
  className,
}: SearchMarketPulseProps) {
  const items = [
    { key: 'results', label: 'نتیجه', value: results.toLocaleString('fa-IR'), icon: BarChart3 },
    { key: 'sellers', label: 'فروشنده', value: sellers.toLocaleString('fa-IR'), icon: Users },
    { key: 'average', label: 'میانگین قیمت', value: averageLabel, icon: Activity },
    { key: 'lowest', label: 'کمترین قیمت', value: lowestLabel, icon: TrendingDown },
    { key: 'views', label: 'بازدید کل', value: views.toLocaleString('fa-IR'), icon: Eye },
  ];

  return (
    <div className={cn('glass mb-4 rounded-2xl border border-border-subtle px-3 py-3 md:px-4', className)}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="flex shrink-0 items-center gap-1.5 text-[10px] font-bold text-muted-foreground">
          <span className="h-1.5 w-1.5 rounded-full bg-success motion-safe:animate-pulse" />
          نبض این جستجو
        </div>

        <div className="grid min-w-0 flex-1 grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3 xl:grid-cols-5">
          {items.map((item) => {
            const ItemIcon = item.icon;
            return (
              <div key={item.key} className="flex min-w-0 items-center gap-2">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-primary/15 bg-primary/10 text-primary">
                  <ItemIcon className="h-3.5 w-3.5" />
                </span>
                <div className="min-w-0">
                  <span className="block text-[9px] text-muted-foreground">{item.label}</span>
                  <b className="block truncate text-[11px] font-semibold tabular-nums text-foreground">
                    {item.value}
                  </b>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <p className="mt-2 text-[8.5px] leading-4 text-muted-foreground/75">
        آمار بر اساس {loadedResults.toLocaleString('fa-IR')} از {results.toLocaleString('fa-IR')} نتیجهٔ بارگذاری‌شده است.
      </p>
    </div>
  );
}
