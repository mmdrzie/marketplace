import Link from 'next/link';
import { ArrowLeft, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

interface SectionHeadingProps {
  title: string;
  subtitle?: string;
  href?: string;
  linkLabel?: string;
  tone?: 'primary' | 'amber';
  icon: LucideIcon;
}

export function SectionHeading({
  title,
  subtitle,
  href,
  linkLabel = 'مشاهده همه',
  tone = 'primary',
  icon: Icon,
}: SectionHeadingProps) {
  const isAmber = tone === 'amber';

  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-border-subtle pb-4">
      <div className="flex min-w-0 items-center gap-3">
        <span
          className={cn(
            'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border',
            isAmber
              ? 'border-amber/25 bg-amber/10 text-amber'
              : 'border-primary/20 bg-primary/10 text-primary',
          )}
        >
          <Icon className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h2 className="truncate text-lg font-bold text-foreground md:text-xl">{title}</h2>
          {subtitle && (
            <p className="mt-0.5 truncate text-[11px] text-foreground/75 md:text-xs">
              {subtitle}
            </p>
          )}
        </div>
      </div>

      {href && (
        <Link
          href={href}
          className="group inline-flex shrink-0 items-center gap-1.5 text-[11px] font-medium text-primary transition-colors hover:text-foreground md:text-xs"
        >
          {linkLabel}
          <ArrowLeft className="h-3.5 w-3.5 transition-transform duration-300 group-hover:-translate-x-0.5" aria-hidden="true" />
        </Link>
      )}
    </div>
  );
}
