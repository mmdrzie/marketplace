'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Monitor, Moon, Sparkles, Sun } from 'lucide-react';
import { useTheme } from 'next-themes';
import { cn } from '@/lib/utils';
import { useThemeTransition } from '@/hooks/useThemeTransition';
import type { ThemePreference } from '@/lib/theme';

const PANEL_WIDTH = 238;

type ThemeOption = {
  value: ThemePreference;
  label: string;
  icon: typeof Sun;
  swatch: string;
  badge?: string;
};

const THEME_OPTIONS: ThemeOption[] = [
  {
    value: 'light',
    label: 'روشن',
    icon: Sun,
    swatch: 'linear-gradient(135deg, #f5e3c5 0%, #e0c7a8 55%, #6b3f22 100%)',
  },
  {
    value: 'dark',
    label: 'تیره',
    icon: Moon,
    swatch: 'linear-gradient(135deg, #2a2a30 0%, #08080a 55%, #c8956e 100%)',
  },
  {
    value: 'chrome',
    label: 'کروم مایع',
    icon: Sparkles,
    swatch: 'linear-gradient(135deg, #f7f9fc 0%, #c9d2dd 30%, #eef2f7 48%, #aab4c2 70%, #f4f7fb 100%)',
    badge: 'جدید',
  },
  {
    value: 'system',
    label: 'هماهنگ با سیستم',
    icon: Monitor,
    swatch: 'linear-gradient(135deg, #f5e3c5 0%, #f5e3c5 49%, #08080a 51%, #08080a 100%)',
  },
];

export interface ThemeMenuProps {
  variant?: 'button' | 'dock';
  wrapperClassName?: string;
  triggerClassName?: string;
  label?: string;
  labelClassName?: string;
}

function TriggerIcon({ theme, className }: { theme: ThemePreference; className?: string }) {
  const Icon = THEME_OPTIONS.find((option) => option.value === theme)?.icon ?? Monitor;
  return <Icon className={className} aria-hidden="true" />;
}

export function ThemeMenu({
  variant = 'button',
  wrapperClassName,
  triggerClassName,
  label,
  labelClassName,
}: ThemeMenuProps) {
  const { theme } = useTheme();
  const setThemeWithTransition = useThemeTransition();
  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState(false);
  const [panelPosition, setPanelPosition] = useState<{ top: number; left: number } | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    const timer = setTimeout(() => setMounted(true), 0);
    return () => clearTimeout(timer);
  }, []);

  const activeTheme: ThemePreference = mounted ? (theme as ThemePreference | undefined) ?? 'system' : 'system';

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;

    const rect = trigger.getBoundingClientRect();
    const estimatedPanelHeight = 236;
    const opensUp = rect.bottom + 12 + estimatedPanelHeight > window.innerHeight;
    const top = opensUp
      ? Math.max(8, rect.top - estimatedPanelHeight - 12)
      : rect.bottom + 12;
    const desiredLeft =
      variant === 'dock'
        ? rect.left + rect.width / 2 - PANEL_WIDTH / 2
        : rect.right - PANEL_WIDTH;
    const left = Math.min(Math.max(8, desiredLeft), window.innerWidth - PANEL_WIDTH - 8);

    setPanelPosition({ top, left });
  }, [variant]);

  const closeMenu = useCallback((returnFocus = false) => {
    setOpen(false);
    if (returnFocus) triggerRef.current?.focus();
  }, []);

  const openMenu = useCallback(() => {
    updatePosition();
    setOpen(true);
  }, [updatePosition]);

  useEffect(() => {
    if (!open) return;

    const focusTimer = window.requestAnimationFrame(() => {
      const activeIndex = THEME_OPTIONS.findIndex((option) => option.value === activeTheme);
      const target = itemRefs.current[activeIndex >= 0 ? activeIndex : 0];
      target?.focus();
    });

    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (panelRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      closeMenu();
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeMenu(true);
        return;
      }

      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();

      const items = itemRefs.current.filter(Boolean) as HTMLButtonElement[];
      if (items.length === 0) return;
      const currentIndex = items.indexOf(document.activeElement as HTMLButtonElement);
      let nextIndex = currentIndex;

      if (event.key === 'ArrowDown') nextIndex = (currentIndex + 1) % items.length;
      if (event.key === 'ArrowUp') nextIndex = (currentIndex - 1 + items.length) % items.length;
      if (event.key === 'Home') nextIndex = 0;
      if (event.key === 'End') nextIndex = items.length - 1;
      items[nextIndex]?.focus();
    };

    const onScroll = (event: Event) => {
      const target = event.target as Node | null;
      if (target && panelRef.current?.contains(target)) return;
      closeMenu();
    };

    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', onScroll, true);

    return () => {
      window.cancelAnimationFrame(focusTimer);
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [activeTheme, closeMenu, open, updatePosition]);

  const handleSelect = (value: ThemePreference) => {
    if (value !== activeTheme) {
      setThemeWithTransition(value, triggerRef.current);
    }
    closeMenu(true);
  };

  const resolvedWrapperClassName = cn(
    variant === 'dock' ? 'dock-item-wrap' : 'relative inline-flex items-center',
    wrapperClassName,
  );
  const resolvedTriggerClassName = cn(
    variant === 'dock' ? 'dock-icon dock-icon--theme' : 'btn btn-ghost btn-sm',
    triggerClassName,
  );

  if (!mounted) {
    return (
      <div className={resolvedWrapperClassName}>
        <div className={resolvedTriggerClassName} aria-hidden="true">
          <Monitor className="h-5 w-5" />
          {variant === 'button' ? <ChevronDown className="h-3 w-3 opacity-60" /> : null}
        </div>
        {label ? <span className={labelClassName ?? 'dock-label'}>{label}</span> : null}
      </div>
    );
  }

  const panel = (
    <div
      ref={panelRef}
      role="menu"
      aria-label="انتخاب تم"
      className="fixed z-[200] max-h-[calc(100vh-16px)] overflow-y-auto rounded-2xl border border-border-subtle p-1.5 shadow-popover glass-strong animate-dropdown"
      style={{
        top: panelPosition?.top ?? 0,
        left: panelPosition?.left ?? 0,
        width: PANEL_WIDTH,
        visibility: panelPosition ? 'visible' : 'hidden',
      }}
    >
      {THEME_OPTIONS.map((option, index) => {
        const active = option.value === activeTheme;
        const Icon = option.icon;
        return (
          <button
            key={option.value}
            ref={(element) => {
              itemRefs.current[index] = element;
            }}
            type="button"
            role="menuitemradio"
            aria-checked={active}
            tabIndex={-1}
            onClick={() => handleSelect(option.value)}
            className={cn(
              'group flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2.5 text-start text-sm transition-colors',
              'text-muted-foreground hover:bg-surface-2/70 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
              active && 'bg-primary/10 text-primary',
            )}
          >
            <span
              aria-hidden="true"
              className="h-8 w-8 shrink-0 rounded-lg border border-border-subtle shadow-inner"
              style={{ background: option.swatch }}
            />
            <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="min-w-0 flex-1 font-medium">{option.label}</span>
            {option.badge ? (
              <span className="rounded-full bg-primary/15 px-1.5 py-0.5 text-[9px] font-bold text-primary">
                {option.badge}
              </span>
            ) : null}
            {active ? <Check className="h-4 w-4 shrink-0" aria-hidden="true" /> : null}
          </button>
        );
      })}
    </div>
  );

  return (
    <div className={resolvedWrapperClassName}>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => (open ? closeMenu() : openMenu())}
        className={resolvedTriggerClassName}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="انتخاب تم"
        title="انتخاب تم"
      >
        <TriggerIcon theme={activeTheme} className={variant === 'dock' ? 'h-5 w-5' : 'h-5 w-5'} />
        {variant === 'button' ? (
          <ChevronDown className="h-3 w-3 opacity-60" aria-hidden="true" />
        ) : null}
      </button>
      {label ? <span className={labelClassName ?? 'dock-label'}>{label}</span> : null}
      {open && panelPosition ? createPortal(panel, document.body) : null}
    </div>
  );
}
