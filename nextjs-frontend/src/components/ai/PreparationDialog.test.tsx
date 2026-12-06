import { describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { render, screen } from '@testing-library/react';
import { PreparationDialog } from './PreparationDialog';

vi.mock('framer-motion', () => {
  const strip = (props: Record<string, unknown>) => {
    const { initial, animate, exit, transition, ...rest } = props;
    void initial;
    void animate;
    void exit;
    void transition;
    return rest;
  };
  return {
    AnimatePresence: ({ children }: { children: ReactNode }) => <>{children}</>,
    m: {
      div: (props: Record<string, unknown>) => (
        <div
          {...(strip(props) as unknown as React.HTMLAttributes<HTMLDivElement>)}
        />
      ),
    },
  };
});

describe('PreparationDialog', () => {
  it('shows a generic preparation message and the percentage', () => {
    render(<PreparationDialog open percent={42} reducedMotion />);

    expect(
      screen.getByRole('dialog', { name: /در حال آماده‌سازی/ }),
    ).toBeTruthy();
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe(
      '42',
    );
    expect(screen.getByText('۴۲٪')).toBeTruthy();
    // The UI must never expose the engine/model names.
    expect(screen.queryByText(/Cilla|مدل|model/i)).toBeNull();
  });

  it('is indeterminate when the total size is not known', () => {
    render(<PreparationDialog open percent={null} reducedMotion />);

    const bar = screen.getByRole('progressbar');
    expect(bar.getAttribute('aria-valuenow')).toBeNull();
    expect(bar.getAttribute('aria-valuetext')).toBe('در حال آماده‌سازی');
  });

  it('closes as soon as preparation finishes', () => {
    const { rerender } = render(
      <PreparationDialog open percent={80} reducedMotion />,
    );
    expect(screen.getByRole('dialog')).toBeTruthy();

    rerender(<PreparationDialog open={false} percent={100} reducedMotion />);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
