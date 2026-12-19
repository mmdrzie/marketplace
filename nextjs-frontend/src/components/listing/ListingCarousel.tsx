'use client';

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { ListingCard } from '@/components/listing/ListingCard';
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion';
import { cn } from '@/lib/utils';
import type { Listing } from '@/types';

interface ListingCarouselProps {
  listings: Listing[];
  /** Milliseconds each slide stays before advancing. */
  intervalMs?: number;
  className?: string;
}

/* 4 cards on desktop, 3 on small laptops, 2 on tablets, 1 on phones. */
const subscribeViewport = (callback: () => void) => {
  window.addEventListener('resize', callback);
  return () => window.removeEventListener('resize', callback);
};
const getPerView = () => {
  const width = window.innerWidth;
  if (width >= 1200) return 4;
  if (width >= 900) return 3;
  if (width >= 640) return 2;
  return 1;
};

function ArrowIcon({ dir }: { dir: 'next' | 'prev' }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn('h-4 w-4', dir === 'prev' ? 'rotate-180' : '')}
      aria-hidden="true"
    >
      <path d="M15 18l-6-6 6-6" />
    </svg>
  );
}

export function ListingCarousel({ listings, intervalMs = 4200, className }: ListingCarouselProps) {
  const perView = useSyncExternalStore(subscribeViewport, getPerView, () => 4);
  const reducedMotion = usePrefersReducedMotion();

  const total = listings.length;
  const loop = total > perView;
  const slides = useMemo(() => (loop ? [...listings, ...listings] : listings), [listings, loop]);

  const [index, setIndex] = useState(0);
  const [animate, setAnimate] = useState(true);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [tabHidden, setTabHidden] = useState(false);
  const [inView, setInView] = useState(false);
  const [touchHold, setTouchHold] = useState(false);

  const trackRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const indexRef = useRef(0);
  const startX = useRef<number | null>(null);
  const holdTimer = useRef<number | null>(null);

  const playing = loop && !reducedMotion && !hovered && !focused && !tabHidden && inView && !touchHold;

  /* Re-align instantly when the layout or the data changes (avoids a stale translate). */
  const layoutKey = `${perView}:${total}`;
  const [activeLayout, setActiveLayout] = useState(layoutKey);
  if (activeLayout !== layoutKey) {
    setActiveLayout(layoutKey);
    setIndex(0);
    setAnimate(false);
  }

  useEffect(() => {
    indexRef.current = index;
  }, [index]);

  /* After a silent jump, restore the transition for the next move. */
  useEffect(() => {
    if (animate) return;
    const id = requestAnimationFrame(() => setAnimate(true));
    return () => cancelAnimationFrame(id);
  }, [animate, index]);

  useEffect(() => {
    const onVisibility = () => setTabHidden(document.visibilityState === 'hidden');
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  /* فقط وقتی بخش در دید است اسلاید خودکار اجرا شود. */
  useEffect(() => {
    const element = rootRef.current;
    if (!element) return;
    const observer = new IntersectionObserver(
      ([entry]) => setInView(entry.isIntersecting),
      { threshold: 0.2 },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const next = useCallback(() => {
    if (!loop) return;
    setAnimate(true);
    setIndex((current) => current + 1);
  }, [loop]);

  const prev = useCallback(() => {
    if (!loop) return;
    if (indexRef.current === 0) {
      // Jump to the cloned copy of the last frame, then step back — looks seamless.
      setAnimate(false);
      setIndex(total);
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          setAnimate(true);
          setIndex(total - 1);
        }),
      );
    } else {
      setAnimate(true);
      setIndex((current) => current - 1);
    }
  }, [loop, total]);

  const goTo = useCallback(
    (target: number) => {
      if (!loop) return;
      setAnimate(true);
      setIndex(target);
    },
    [loop],
  );

  /* Infinite loop: after the clone of the first card lands, snap back silently. */
  const handleTransitionEnd = (event: React.TransitionEvent<HTMLDivElement>) => {
    if (event.target !== trackRef.current || event.propertyName !== 'transform') return;
    if (indexRef.current >= total) {
      setAnimate(false);
      setIndex(indexRef.current - total);
    }
  };

  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(next, intervalMs);
    return () => window.clearInterval(id);
  }, [playing, next, intervalMs]);

  /* بعد از لمس، چند ثانیه مکث تا کاربر بتواند کارت را ببیند. */
  useEffect(() => {
    return () => {
      if (holdTimer.current !== null) window.clearTimeout(holdTimer.current);
    };
  }, []);

  const holdOnTouch = () => {
    setTouchHold(true);
    if (holdTimer.current !== null) window.clearTimeout(holdTimer.current);
    holdTimer.current = window.setTimeout(() => setTouchHold(false), 8000);
  };

  const onPointerDown = (event: React.PointerEvent) => {
    if (event.pointerType === 'mouse') return;
    startX.current = event.clientX;
    holdOnTouch();
  };
  const onPointerUp = (event: React.PointerEvent) => {
    if (startX.current === null) return;
    const delta = event.clientX - startX.current;
    startX.current = null;
    if (Math.abs(delta) < 40) return;
    if (delta > 0) next();
    else prev();
  };

  if (total === 0) return null;

  const activeDot = index % total;
  const offset = index * (100 / perView);

  return (
    <div
      ref={rootRef}
      className={cn('relative flex flex-col', className)}
      role="group"
      aria-roledescription="carousel"
      aria-label="جدیدترین آگهی‌ها"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocusCapture={() => setFocused(true)}
      onBlurCapture={() => setFocused(false)}
      onKeyDown={(event) => {
        if (event.key === 'ArrowLeft') {
          event.preventDefault();
          next();
        } else if (event.key === 'ArrowRight') {
          event.preventDefault();
          prev();
        }
      }}
    >
      {/* نوار پایین: افکت تیرگی لبه‌ها + درخشش محیطی */}
      <div className="pointer-events-none absolute -inset-x-6 -top-10 h-40 rounded-full bg-primary/[0.06] blur-[80px]" aria-hidden="true" />

      <div
        className="relative order-2 overflow-hidden px-1.5 py-4 -my-4 sm:px-2 md:order-1"
        style={{
          maskImage:
            'linear-gradient(to right, transparent 0, #000 1.2%, #000 98.8%, transparent 100%)',
          WebkitMaskImage:
            'linear-gradient(to right, transparent 0, #000 1.2%, #000 98.8%, transparent 100%)',
          touchAction: 'pan-y',
        }}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerCancel={() => {
          startX.current = null;
        }}
      >
        <div
          ref={trackRef}
          className="flex items-stretch"
          style={{
            transform: `translate3d(${offset}%, 0, 0)`,
            transition: animate && !reducedMotion ? 'transform 680ms cubic-bezier(0.22, 1, 0.36, 1)' : 'none',
            willChange: 'transform',
          }}
          onTransitionEnd={handleTransitionEnd}
        >
          {slides.map((listing, slideIndex) => {
            const isClone = slideIndex >= total;
            return (
              <div
                key={`${listing.id}-${slideIndex}`}
                className="shrink-0 px-2 sm:px-2.5"
                style={{ width: `${100 / perView}%` }}
                role="group"
                aria-roledescription="slide"
                aria-label={`${(slideIndex % total) + 1} از ${total}`}
                aria-hidden={isClone || undefined}
                inert={isClone || undefined}
              >
                <ListingCard
                  listing={listing}
                  priority={slideIndex < perView}
                  enableViewTransition={!isClone}
                />
              </div>
            );
          })}
        </div>
      </div>

      {/* کنترل‌ها */}
      <div className="order-1 mb-1 flex flex-nowrap items-center justify-between gap-3 md:order-2 md:mb-0 md:mt-6">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={prev}
            disabled={!loop}
            aria-label="آگهی قبلی"
            className="btn-icon h-10 w-10 disabled:cursor-not-allowed disabled:opacity-40 sm:h-11 sm:w-11"
          >
            <ArrowIcon dir="prev" />
          </button>
          <button
            type="button"
            onClick={next}
            disabled={!loop}
            aria-label="آگهی بعدی"
            className="btn-icon h-10 w-10 disabled:cursor-not-allowed disabled:opacity-40 sm:h-11 sm:w-11"
          >
            <ArrowIcon dir="next" />
          </button>
        </div>

        <div className="flex shrink-0 items-center gap-2 sm:gap-3">
          <div className="relative h-[3px] w-14 sm:w-24 md:w-40 overflow-hidden rounded-full bg-border/70" aria-hidden="true">
            {!reducedMotion && loop && (
              <div
                key={index}
                className="chrome-surface absolute inset-0 origin-right rounded-full bg-primary/80 animate-carousel-progress"
                style={{
                  animationDuration: `${intervalMs}ms`,
                  animationPlayState: playing ? 'running' : 'paused',
                }}
              />
            )}
          </div>
          <div className="hidden items-center gap-1.5 sm:flex" aria-hidden="true">
            {listings.slice(0, Math.min(total, 8)).map((listing, dotIndex) => (
              <button
                key={listing.id}
                type="button"
                tabIndex={-1}
                onClick={() => goTo(dotIndex)}
                className={cn(
                  'h-1.5 rounded-full transition-all duration-300',
                  dotIndex === activeDot ? 'chrome-surface w-5 bg-primary' : 'w-1.5 bg-border hover:bg-muted-foreground/50',
                )}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
