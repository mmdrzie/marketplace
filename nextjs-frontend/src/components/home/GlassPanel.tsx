import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export function GlassPanel({
  children,
  className,
  contentClassName,
}: {
  children: ReactNode;
  className?: string;
  contentClassName?: string;
}) {
  return (
    <div className={cn('glass-3d', className)}>
      <div className="glass-3d__inner">
        <div className="glass-3d__spotlight" aria-hidden="true" />
        <div className={cn('glass-3d__content', contentClassName)}>{children}</div>
      </div>
    </div>
  );
}
