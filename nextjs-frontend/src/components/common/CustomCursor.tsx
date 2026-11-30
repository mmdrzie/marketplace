'use client';

import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

type CursorState = 'default' | 'link' | 'text' | 'view';

const LERP_PER_FRAME = 0.6;
const IDLE_MS = 2200;
const HOVER_CHECK_MS = 50;

/**
 * All cursor styling lives in this injected sheet so globals.css stays
 * untouched. The native Windows cursor is hidden everywhere; form controls
 * use the custom I-beam instead of the system caret.
 */
const CURSOR_CSS = `
html, body, *, *::before, *::after { cursor: none !important; }
.cc-root {
  position: fixed; top: 0; left: 0; width: 0; height: 0;
  pointer-events: none; z-index: 99999; opacity: 0;
  transition: opacity 200ms ease; will-change: transform;
}
.cc-dot, .cc-bar, .cc-view { position: absolute; top: 0; left: 0; }
.cc-dot {
  width: 6px; height: 6px; margin: -3px 0 0 -3px; border-radius: 9999px;
  background: var(--color-primary);
  transition: width 180ms ease, height 180ms ease, margin 180ms ease,
    opacity 180ms ease, background-color 180ms ease;
}
.cc-bar {
  width: 2px; height: 22px; margin: -11px 0 0 -1px; border-radius: 2px;
  background: var(--color-primary); opacity: 0; transition: opacity 150ms ease;
}
.cc-view {
  display: flex; align-items: center; gap: 6px; padding: 4px 9px;
  border-radius: 9999px; background: var(--color-primary); color: #fff;
  font-size: 11px; font-weight: 600; line-height: 1; white-space: nowrap;
  opacity: 0; transform: translate(calc(-100% - 14px), -50%);
  transition: opacity 150ms ease;
}
.cc-root[data-state="link"] .cc-dot {
  width: 26px; height: 26px; margin: -13px 0 0 -13px;
  background: color-mix(in srgb, var(--color-primary) 18%, transparent);
  border: 2px solid var(--color-primary);
}
.cc-root[data-state="text"] .cc-dot { opacity: 0; }
.cc-root[data-state="text"] .cc-bar { opacity: 1; }
.cc-root[data-state="view"] .cc-dot { width: 9px; height: 9px; margin: -4.5px 0 0 -4.5px; }
.cc-root[data-state="view"] .cc-view { opacity: 1; }
@media (prefers-reduced-motion: reduce) {
  .cc-root, .cc-root * { transition: none !important; }
}
`;

/** "مشاهده" only when the pointer is over a real link inside a card. */
function isViewTarget(el: Element | null): boolean {
  if (!el) return false;
  const link = el.closest('a[href], [role="link"][href]');
  if (!link) return false;
  return !!el.closest('[data-cursor-card], [data-cursor-view], .glass-3d, article') ||
    !!link.closest('[data-cursor-card], [data-cursor-view], .glass-3d, article');
}

function resolveState(el: Element | null): CursorState {
  if (!el) return 'default';
  if (isViewTarget(el)) return 'view';
  if (el.closest('a[href], button, [role="button"], summary, label')) return 'link';
  if (el.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"], p, h1, h2, h3, h4, h5, h6, li, blockquote, [data-cursor-text]')) return 'text';
  return 'default';
}

export function CustomCursor() {
  const rootRef = useRef<HTMLDivElement>(null);
  const pos = useRef({ x: -9999, y: -9999 });
  const target = useRef({ x: -9999, y: -9999 });
  const raf = useRef(0);
  const lastFrame = useRef(0);
  const lastMove = useRef(0);
  const lastHoverCheck = useRef(0);
  const shown = useRef(false);
  const alive = useRef(false);
  const state = useRef<CursorState>('default');

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (window.matchMedia('(pointer: coarse)').matches) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const style = document.createElement('style');
    style.textContent = CURSOR_CSS;
    document.head.appendChild(style);

    const setState = (next: CursorState) => {
      if (state.current === next) return;
      state.current = next;
      if (rootRef.current) rootRef.current.dataset.state = next;
    };

    const loop = (now: number) => {
      if (!alive.current) return;
      const dt = lastFrame.current ? Math.min(now - lastFrame.current, 64) : 16.67;
      lastFrame.current = now;
      // Frame-rate independent lerp: same easing at 60/120/144 Hz.
      const t = 1 - Math.pow(1 - LERP_PER_FRAME, dt / 16.67);
      pos.current.x += (target.current.x - pos.current.x) * t;
      pos.current.y += (target.current.y - pos.current.y) * t;

      if (rootRef.current) {
        rootRef.current.style.transform =
          `translate3d(${pos.current.x}px, ${pos.current.y}px, 0)`;
      }

      const remaining =
        Math.abs(target.current.x - pos.current.x) +
        Math.abs(target.current.y - pos.current.y);
      const idle = now - lastMove.current > IDLE_MS;
      if (idle && remaining < 0.5) {
        // Park the cursor and release the rAF entirely while idle.
        raf.current = 0;
        lastFrame.current = 0;
        return;
      }
      raf.current = requestAnimationFrame(loop);
    };

    const ensureLoop = () => {
      if (!alive.current || raf.current) return;
      lastFrame.current = 0;
      raf.current = requestAnimationFrame(loop);
    };

    const onMove = (e: MouseEvent) => {
      target.current.x = e.clientX;
      target.current.y = e.clientY;
      if (!shown.current) {
        pos.current.x = e.clientX;
        pos.current.y = e.clientY;
      }
      shown.current = true;
      lastMove.current = performance.now();
      if (rootRef.current) rootRef.current.style.opacity = '1';
      ensureLoop();

      const now = lastMove.current;
      if (now - lastHoverCheck.current < HOVER_CHECK_MS) return;
      lastHoverCheck.current = now;
      setState(resolveState(document.elementFromPoint(e.clientX, e.clientY)));
    };

    const onLeave = () => {
      if (rootRef.current) rootRef.current.style.opacity = '0';
    };

    const onEnter = () => {
      if (!shown.current) return;
      if (rootRef.current) rootRef.current.style.opacity = '1';
      lastMove.current = performance.now();
      ensureLoop();
    };

    const onVisibility = () => {
      if (document.hidden) {
        cancelAnimationFrame(raf.current);
        raf.current = 0;
        lastFrame.current = 0;
      } else {
        onEnter();
      }
    };

    window.addEventListener('mousemove', onMove, { passive: true });
    document.addEventListener('mouseleave', onLeave);
    document.addEventListener('mouseenter', onEnter);
    document.addEventListener('visibilitychange', onVisibility);

    alive.current = true;

    return () => {
      alive.current = false;
      cancelAnimationFrame(raf.current);
      raf.current = 0;
      style.remove();
      window.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseleave', onLeave);
      document.removeEventListener('mouseenter', onEnter);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div ref={rootRef} className="cc-root" data-state="default">
      <span className="cc-dot" />
      <span className="cc-bar" />
      <span className="cc-view">مشاهده</span>
    </div>,
    document.body
  );
}
