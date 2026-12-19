import Link from 'next/link';
import { buildArticlesHref, type HubSection } from '@/lib/contentHub';
import { cn, toPersianNumber } from '@/lib/utils';
import { ChromeShaderSurface } from '@/components/common/ChromeShaderSurface';

interface HubTabsProps {
  active: HubSection;
  counts: Record<HubSection, number>;
  q?: string;
}

const TABS: Array<{ key: HubSection; label: string }> = [
  { key: 'all', label: 'همه' },
  { key: 'news', label: 'اخبار' },
  { key: 'knowledge', label: 'دانشنامه' },
];

export function HubTabs({ active, counts, q }: HubTabsProps) {
  return (
    <nav
      aria-label="بخش‌های محتوا"
      className="glass mb-6 grid w-full grid-cols-3 gap-1 rounded-2xl p-1 sm:mx-auto sm:inline-flex sm:w-auto"
    >
      {TABS.map((tab) => {
        const isActive = active === tab.key;
        return (
          <Link
            key={tab.key}
            href={buildArticlesHref({ section: tab.key, q })}
            aria-current={isActive ? 'page' : undefined}
            className={cn(
              'relative isolate inline-flex items-center justify-center gap-2 overflow-hidden rounded-xl px-4 py-2.5 text-xs font-medium transition-all duration-300',
              isActive
                ? 'chrome-surface bg-primary text-primary-foreground shadow-glow-primary'
                : 'text-foreground/75 hover:bg-surface-2/60 hover:text-foreground',
            )}
          >
            {isActive ? <ChromeShaderSurface inset="-100px" maxPixelCount={300_000} /> : null}
            <span className="relative z-10">{tab.label}</span>
            <span
              className={cn(
                'relative z-10 min-w-5 rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums',
                isActive ? 'chrome-surface bg-primary-foreground/20 text-primary-foreground' : 'bg-surface-2 text-muted-foreground',
              )}
            >
              {toPersianNumber(counts[tab.key])}
            </span>
          </Link>
        );
      })}
    </nav>
  );
}
