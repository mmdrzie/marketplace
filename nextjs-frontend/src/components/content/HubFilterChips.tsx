import Link from 'next/link';
import { cn, toPersianNumber } from '@/lib/utils';

export interface FilterChipItem {
  key: string;
  label: string;
  href: string;
  count?: number;
  active?: boolean;
}

interface HubFilterChipsProps {
  label: string;
  items: FilterChipItem[];
  ariaLabel?: string;
}

export function HubFilterChips({ label, items, ariaLabel }: HubFilterChipsProps) {
  if (items.length <= 1) return null;

  return (
    <div className="mb-5">
      <p className="mb-2 text-[11px] font-medium text-muted-foreground">{label}</p>
      <div
        className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        aria-label={ariaLabel ?? label}
        role="group"
      >
        {items.map((item) => (
          <Link
            key={item.key}
            href={item.href}
            aria-current={item.active ? 'page' : undefined}
            className={cn(
              'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-medium transition-all duration-300',
              item.active
                ? 'chrome-surface border-primary/30 bg-primary/10 text-primary'
                : 'border-border-subtle bg-surface/40 text-foreground/75 hover:border-primary/25 hover:text-foreground',
            )}
          >
            {item.label}
            {typeof item.count === 'number' && (
              <span
                className={cn(
                  'rounded-full px-1.5 text-[10px] tabular-nums',
                  item.active ? 'chrome-surface bg-primary/15 text-primary' : 'bg-surface-2 text-muted-foreground',
                )}
              >
                {toPersianNumber(item.count)}
              </span>
            )}
          </Link>
        ))}
      </div>
    </div>
  );
}
