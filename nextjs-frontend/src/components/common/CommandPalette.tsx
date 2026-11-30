'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { QUICK_LINKS } from '@/config/nav';
import { ICON_PATHS } from '@/lib/icons';
import { cn } from '@/lib/utils';
import { FocusTrap } from './FocusTrap';

type Palette = { open: () => void; close: () => void; isOpen: boolean };
const PaletteContext = createContext<Palette | null>(null);

export function useCommandPalette(): Palette {
  const ctx = useContext(PaletteContext);
  if (!ctx) throw new Error('useCommandPalette must be used inside CommandPaletteProvider');
  return ctx;
}

const Icon = ({ d, className = 'w-5 h-5' }: { d: string; className?: string }) => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <path d={d} />
  </svg>
);

export function CommandPaletteProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const openRef = useRef(false);

  const close = useCallback(() => {
    setIsOpen(false);
    setQuery('');
    setActive(0);
  }, []);
  const open = useCallback(() => {
    setQuery('');
    setActive(0);
    setIsOpen(true);
  }, []);

  useEffect(() => { openRef.current = isOpen; }, [isOpen]);

  const links = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return QUICK_LINKS;
    return QUICK_LINKS.filter((l) => l.label.includes(q) || l.keywords.toLowerCase().includes(q));
  }, [query]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (openRef.current) close();
        else {
          open();
          window.setTimeout(() => inputRef.current?.focus(), 40);
        }
        return;
      }
      if (!openRef.current) return;
      if (e.key === 'Escape') { e.preventDefault(); close(); return; }
      if (e.key === 'ArrowDown') { e.preventDefault(); setActive((v) => (v + 1) % Math.max(links.length, 1)); }
      if (e.key === 'ArrowUp') { e.preventDefault(); setActive((v) => (v - 1 + Math.max(links.length, 1)) % Math.max(links.length, 1)); }
      if (e.key === 'Enter' && links[active]) {
        e.preventDefault();
        router.push(links[active].href);
        close();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [close, open, links, active, router]);

  const value = useMemo(() => ({ open, close, isOpen }), [open, close, isOpen]);

  return (
    <PaletteContext.Provider value={value}>
      {children}
      <div
        className={cn(
          'fixed inset-0 z-[80] flex items-start justify-center pt-[10vh] p-4 transition-opacity duration-300 ease-out',
          isOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none',
        )}
        inert={!isOpen}
      >
        <button type="button" aria-label="بستن جستجو" className="fixed inset-0 bg-overlay backdrop-blur-sm" onClick={close} tabIndex={-1} />
        <FocusTrap active={isOpen}>
          <div
            className={cn(
              'relative z-10 w-full max-w-2xl bg-surface-1/90 border border-border/50 rounded-2xl shadow-2xl backdrop-blur-2xl overflow-hidden transition-all duration-300 ease-out',
              isOpen ? 'opacity-100 scale-100 translate-y-0' : 'opacity-0 scale-95 -translate-y-4',
            )}
            role="dialog"
            aria-modal={isOpen}
            aria-label="جستجوی سریع"
          >
            <div className="p-4 border-b border-border/30 flex items-center gap-3 bg-surface-2/40">
              <Icon d={ICON_PATHS.search} className="w-5 h-5 text-muted-foreground shrink-0" />
              <input
                ref={inputRef}
                value={query}
                onChange={(e) => { setQuery(e.target.value); setActive(0); }}
                placeholder="جستجو در ابزارها و صفحات..."
                aria-label="جستجو در ابزارها و صفحات"
                className="flex-1 bg-transparent text-sm text-foreground placeholder:text-muted-foreground outline-none"
              />
              <button onClick={close} className="flex items-center justify-center w-8 h-8 rounded-lg hover:bg-surface-3 transition-colors text-muted-foreground" aria-label="بستن">
                <Icon d={ICON_PATHS.close} className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 max-h-[50vh] overflow-y-auto">
              {links.length > 0 ? (
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  {links.map((link, i) => (
                    <Link
                      key={link.href}
                      href={link.href}
                      onClick={close}
                      onMouseEnter={() => setActive(i)}
                      className={cn(
                        'flex flex-col items-start gap-3 p-4 rounded-xl border transition-all h-full',
                        active === i ? 'border-primary/40 bg-primary/10' : 'border-border/30 bg-surface-2/30 hover:border-primary/30 hover:bg-primary/5',
                      )}
                    >
                      <span className="w-9 h-9 rounded-lg bg-surface-2 flex items-center justify-center transition-colors">
                        <Icon d={link.icon} className={cn('w-4 h-4', active === i ? 'text-primary' : 'text-muted-foreground')} />
                      </span>
                      <span className="text-xs font-medium text-muted-foreground">{link.label}</span>
                    </Link>
                  ))}
                </div>
              ) : (
                <div className="py-10 text-center text-sm text-muted-foreground" role="status">
                  نتیجهای برای «{query}» یافت نشد.
                </div>
              )}
            </div>

            <div className="px-5 py-3 border-t border-border/30 bg-surface-2/20 text-xs text-muted-foreground flex justify-between items-center">
              <span className="flex items-center gap-2">
                <kbd className="bg-surface-2 border border-border rounded px-1.5 py-0.5 font-sans">↑↓</kbd>
                <kbd className="bg-surface-2 border border-border rounded px-1.5 py-0.5 font-sans">Enter</kbd>
                <kbd className="bg-surface-2 border border-border rounded px-1.5 py-0.5 font-sans">ESC</kbd>
              </span>
              <span>پلتفرم تخصصی بازارگاه</span>
            </div>
          </div>
        </FocusTrap>
      </div>
    </PaletteContext.Provider>
  );
}
