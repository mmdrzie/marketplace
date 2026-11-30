'use client';

import { useEffect, useState, useCallback, useRef } from 'react';
import {
  AnimatePresence,
  animate as animateValue,
  motion,
  useMotionValue,
  useReducedMotion,
} from 'framer-motion';

function SvgIcon({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" className={className || 'h-5 w-5'} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      {children}
    </svg>
  );
}

export type ToastType = 'success' | 'error' | 'info' | 'warning';

interface ToastData {
  id: string;
  type: ToastType;
  title: string;
  message?: string;
  duration?: number;
}

const icons: Record<ToastType, React.ReactNode> = {
  success: <><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" /><polyline points="22 4 12 14.01 9 11.01" /></>,
  error: <path d="M12 8v4m0 4h.01M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z" />,
  info: <><circle cx="12" cy="12" r="10" /><line x1="12" y1="16" x2="12" y2="12" /><line x1="12" y1="8" x2="12.01" y2="8" /></>,
  warning: <><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" /><line x1="12" y1="9" x2="12" y2="13" /><line x1="12" y1="17" x2="12.01" y2="17" /></>,
};

// Flat surfaces — no per-toast backdrop blur on small controls.
const colors: Record<ToastType, string> = {
  success: 'border-success/30 text-success',
  error: 'border-destructive/30 text-destructive',
  info: 'border-accent-blue/30 text-accent-blue',
  warning: 'border-warning/30 text-warning',
};

const MAX_VISIBLE = 3;
const SWIPE_THRESHOLD = 72;

let addToastExternal: ((toast: Omit<ToastData, 'id'>) => void) | null = null;

export function toast(data: Omit<ToastData, 'id'>) {
  addToastExternal?.(data);
}

export function ToastContainer() {
  const [toasts, setToasts] = useState<ToastData[]>([]);

  const addToast = useCallback((data: Omit<ToastData, 'id'>) => {
    const id = typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : Math.random().toString(36).slice(2);
    setToasts((prev) => [...prev, { ...data, id }].slice(-MAX_VISIBLE));
  }, []);

  useEffect(() => {
    addToastExternal = addToast;
    return () => { addToastExternal = null; };
  }, [addToast]);

  const removeToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  return (
    <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-50 flex flex-col gap-2 w-full max-w-sm pointer-events-none">
      <AnimatePresence initial={false}>
        {toasts.map((t, i) => (
          <ToastItem key={t.id} toast={t} index={i} removeToast={removeToast} />
        ))}
      </AnimatePresence>
    </div>
  );
}

function ToastItem({ toast: t, removeToast, index }: { toast: ToastData; index: number; removeToast: (id: string) => void }) {
  const reduced = useReducedMotion();
  const onClose = useCallback(() => removeToast(t.id), [removeToast, t.id]);
  const remaining = useRef(t.duration ?? 3500);
  const startedAt = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pauseCount = useRef(0);

  const clearTimer = useCallback(() => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  }, []);

  const schedule = useCallback(() => {
    clearTimer();
    startedAt.current = performance.now();
    timer.current = setTimeout(onClose, Math.max(0, remaining.current));
  }, [clearTimer, onClose]);

  useEffect(() => {
    schedule();
    return clearTimer;
  }, [schedule, clearTimer]);

  const pause = useCallback(() => {
    if (pauseCount.current++ > 0) return;
    if (timer.current) {
      clearTimer();
      remaining.current = Math.max(0, remaining.current - (performance.now() - startedAt.current));
    }
  }, [clearTimer]);

  const resume = useCallback(() => {
    pauseCount.current = Math.max(0, pauseCount.current - 1);
    if (pauseCount.current > 0 || timer.current) return;
    schedule();
  }, [schedule]);

  const dragX = useMotionValue(0);
  const startX = useRef<number | null>(null);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    // Let the close button keep its own click behaviour.
    if ((e.target as HTMLElement).closest('button')) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    startX.current = e.clientX;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* unsupported */ }
    pause();
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (startX.current === null) return;
    dragX.set(e.clientX - startX.current);
  };

  const endDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (startX.current === null) return;
    const dx = dragX.get();
    startX.current = null;
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    resume();
    if (Math.abs(dx) > SWIPE_THRESHOLD) {
      onClose();
      return;
    }
    if (reduced) dragX.set(0);
    else animateValue(dragX, 0, { type: 'spring', stiffness: 500, damping: 36 });
  };

  return (
    <motion.div
      role={t.type === 'error' ? 'alert' : 'status'}
      aria-live={t.type === 'error' ? 'assertive' : 'polite'}
      style={{ x: dragX }}
      initial={reduced ? false : { opacity: 0, y: 14, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={reduced ? { opacity: 0 } : { opacity: 0, x: 90, scale: 0.96 }}
      transition={{ duration: reduced ? 0 : 0.26, delay: reduced ? 0 : index * 0.05, ease: 'easeOut' }}
      onMouseEnter={pause}
      onMouseLeave={resume}
      onFocusCapture={pause}
      onBlurCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) resume();
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      className={`pointer-events-auto flex items-start gap-3 px-4 py-3 rounded-2xl border border-l-[3px] bg-surface shadow-xl select-none ${colors[t.type]}`}
    >
      <div className="shrink-0 mt-0.5">
        <SvgIcon className="h-5 w-5">{icons[t.type]}</SvgIcon>
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-bold">{t.title}</p>
        {t.message && <p className="text-xs opacity-80 mt-0.5">{t.message}</p>}
      </div>
      <button onClick={onClose} aria-label="بستن اعلان" className="shrink-0 opacity-60 hover:opacity-100 transition-opacity">
        <SvgIcon className="h-4 w-4"><path d="M18 6L6 18M6 6l12 12" /></SvgIcon>
      </button>
    </motion.div>
  );
}
