import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, screen, act } from '@testing-library/react';

// Toast behaviour (auto-dismiss, content, close) is independent of animation.
// A lightweight mock keeps the timer assertions deterministic under fake timers.
const MotionDiv = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  function MotionDiv(props, ref) {
    return <div ref={ref} {...props} />;
  },
);

vi.mock('framer-motion', () => ({
  AnimatePresence: ({ children }: { children: React.ReactNode }) => children,
  motion: { div: MotionDiv },
  useMotionValue: () => ({ get: () => 0, set: () => {} }),
  useReducedMotion: () => false,
  animate: () => {},
}));

const { ToastContainer, toast } = await import('./Toast');

describe('Toast', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('renders container without toasts', () => {
    render(<ToastContainer />);
    expect(document.querySelector('.fixed')).toBeInTheDocument();
  });

  it('shows toast when toast() is called', () => {
    render(<ToastContainer />);
    act(() => { toast({ type: 'success', title: 'success title' }); });
    expect(screen.getByText('success title')).toBeInTheDocument();
  });

  it('shows message when provided', () => {
    render(<ToastContainer />);
    act(() => { toast({ type: 'error', title: 'error', message: 'description' }); });
    expect(screen.getByText('description')).toBeInTheDocument();
  });

  it('auto-dismisses after default 3500ms', () => {
    render(<ToastContainer />);
    act(() => { toast({ type: 'info', title: 'auto dismiss' }); });
    expect(screen.getByText('auto dismiss')).toBeInTheDocument();

    act(() => { vi.advanceTimersByTime(3500); });
    expect(screen.queryByText('auto dismiss')).not.toBeInTheDocument();
  });
});
