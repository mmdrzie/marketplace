import Link from 'next/link';
import { Newspaper } from 'lucide-react';

interface EmptyAction {
  href: string;
  label: string;
  primary?: boolean;
}

interface ContentEmptyStateProps {
  title: string;
  description: string;
  actions?: EmptyAction[];
}

export function ContentEmptyState({ title, description, actions = [] }: ContentEmptyStateProps) {
  return (
    <div className="glass flex flex-col items-center justify-center rounded-3xl border border-border-subtle px-6 py-16 text-center">
      <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl border border-border-subtle bg-surface-2/50 text-muted-foreground">
        <Newspaper className="h-7 w-7" aria-hidden="true" />
      </div>
      <p className="font-bold text-foreground">{title}</p>
      <p className="mt-1 max-w-md text-sm leading-7 text-foreground/75">{description}</p>
      {actions.length > 0 && (
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
          {actions.map((action) => (
            <Link
              key={action.href}
              href={action.href}
              className={`btn rounded-xl ${action.primary ? 'btn-primary' : 'btn-glass'}`}
            >
              {action.label}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
