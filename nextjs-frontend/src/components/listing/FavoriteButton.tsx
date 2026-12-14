'use client';

import { memo, useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { useToggleFavorite, useFavorites } from '@/hooks/useFavorites';
import { toast } from '@/components/common/Toast';

const BURST_CSS = `
@keyframes fav-burst-dot {
  from { transform: translate(-50%, -50%) scale(0.6); opacity: 0.95; }
  to { transform: translate(calc(-50% + var(--dx)), calc(-50% + var(--dy))) scale(0); opacity: 0; }
}
.cc-fav-dot {
  position: absolute; left: 50%; top: 50%; width: 4px; height: 4px;
  border-radius: 9999px; background: currentColor; pointer-events: none;
  animation: fav-burst-dot 520ms ease-out forwards;
}
@media (prefers-reduced-motion: reduce) {
  .cc-fav-dot { animation: none; opacity: 0 !important; }
}
`;
let burstStylesInjected = false;
function ensureBurstStyles() {
  if (burstStylesInjected || typeof document === 'undefined') return;
  const style = document.createElement('style');
  style.textContent = BURST_CSS;
  document.head.appendChild(style);
  burstStylesInjected = true;
}

const BURST_DIRS = Array.from({ length: 6 }, (_, i) => {
  const rad = ((i * 60 - 90) * Math.PI) / 180;
  return {
    '--dx': `${(Math.cos(rad) * 17).toFixed(1)}px`,
    '--dy': `${(Math.sin(rad) * 17).toFixed(1)}px`,
  } as React.CSSProperties;
});

export const FavoriteButton = memo(function FavoriteButton({ listingId, className, size = 'md' }: { listingId: string | number; className?: string; size?: 'sm' | 'md' | 'lg' }) {
  const { data: favorites } = useFavorites();
  const isFavInitially = (favorites as Array<{ id: string | number }> | undefined)?.some((f) => f.id === listingId) ?? false;
  const [isFav, setIsFav] = useState(isFavInitially);
  const [burstId, setBurstId] = useState(0);
  const burstTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reduced = useReducedMotion();
  const toggleFav = useToggleFavorite();

  // Keep the icon in sync when the favorites query finishes loading or is
  // invalidated after a toggle elsewhere in the app.
  useEffect(() => {
    setIsFav(!!favorites?.some((f) => f.id === listingId));
  }, [favorites, listingId]);

  useEffect(() => () => {
    if (burstTimer.current) clearTimeout(burstTimer.current);
  }, []);

  const toggle = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    const newState = !isFav;
    setIsFav(newState);

    if (newState && !reduced) {
      ensureBurstStyles();
      setBurstId((id) => id + 1);
      if (burstTimer.current) clearTimeout(burstTimer.current);
      burstTimer.current = setTimeout(() => setBurstId(0), 560);
    }

    toggleFav.mutate(listingId, {
      onSuccess: () => {
        toast({ type: newState ? 'success' : 'info', title: newState ? 'به علاقه‌مندی‌ها اضافه شد' : 'از علاقه‌مندی‌ها حذف شد' });
      },
      onError: () => {
        setIsFav(!newState);
        toast({ type: 'error', title: 'خطا', message: 'عملیات ناموفق بود' });
      },
    });
  };

  return (
    <motion.button
      onClick={toggle}
      disabled={toggleFav.isPending}
      whileTap={reduced ? undefined : { scale: 0.86 }}
      transition={{ type: 'spring', stiffness: 520, damping: 18, mass: 0.5 }}
      aria-label={isFav ? 'حذف از علاقه‌مندی‌ها' : 'افزودن به علاقه‌مندی‌ها'}
      aria-pressed={isFav}
      className={`relative flex items-center justify-center rounded-xl transition-all duration-200 bg-background/60 border border-border-subtle ${size === 'sm' ? 'w-9 h-9' : size === 'lg' ? 'w-11 h-11' : 'w-10 h-10'} ${isFav ? 'text-destructive border-destructive/40 bg-destructive/10' : 'text-muted-foreground hover:text-destructive hover:border-destructive/30'} ${className || ''}`}
      title={isFav ? 'حذف از علاقه‌مندی‌ها' : 'افزودن به علاقه‌مندی‌ها'}
    >
      {burstId > 0 && !reduced && BURST_DIRS.map((dir, i) => (
        <span key={`${burstId}-${i}`} className="cc-fav-dot" style={dir} aria-hidden="true" />
      ))}
      {toggleFav.isPending ? (
        <svg className={`animate-spin ${size === 'sm' ? 'h-3.5 w-3.5' : size === 'lg' ? 'h-5 w-5' : 'h-4 w-4'}`} viewBox="0 0 24 24" fill="none">
          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
        </svg>
      ) : (
        <svg xmlns="http://www.w3.org/2000/svg" className={size === 'sm' ? 'h-3.5 w-3.5' : size === 'lg' ? 'h-5 w-5' : 'h-4 w-4'} viewBox="0 0 24 24" fill={isFav ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" />
        </svg>
      )}
    </motion.button>
  );
});
