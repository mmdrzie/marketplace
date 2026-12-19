'use client';

import { forwardRef, type ButtonHTMLAttributes } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { ChromeShaderSurface } from '@/components/common/ChromeShaderSurface';

const buttonVariants = cva('btn', {
  variants: {
    variant: {
      primary: 'btn-primary',
      glass: 'btn-glass',
      ghost: 'btn-ghost',
      danger: 'btn-danger',
      success: 'btn-success',
      warning: 'btn-warning',
    },
    size: {
      md: '',
      sm: 'btn-sm',
      lg: 'btn-lg',
      xl: 'btn-xl',
    },
  },
  defaultVariants: {
    variant: 'primary',
    size: 'lg',
  },
});

export interface ButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  loading?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, loading, disabled, children, ...props }, ref) => {
    const isPrimary = (variant ?? 'primary') === 'primary';

    return (
      <button
        ref={ref}
        className={cn(
          buttonVariants({ variant, size }),
          isPrimary && 'relative isolate overflow-hidden',
          className,
        )}
        disabled={disabled || loading}
        aria-busy={loading || undefined}
        {...props}
      >
        {isPrimary ? <ChromeShaderSurface inset="-180px" maxPixelCount={360_000} /> : null}
        <span className="relative z-10 inline-flex items-center justify-center gap-2">
          {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
          {children}
        </span>
      </button>
    );
  },
);
Button.displayName = 'Button';

export { buttonVariants };
