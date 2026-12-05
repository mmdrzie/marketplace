'use client';

import { CalendarDays, Cog, Fuel, Gauge, Palette } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { cn, toPersianNumber } from '@/lib/utils';
import type { Listing } from '@/types';

const MACHINERY_CATEGORIES = new Set([
  'construction-machinery',
  'agricultural-machinery',
  'industrial-machinery',
  'lvdr-chrkhy',
  'lvdr-bkhv',
  'lvdr-znjyry',
  'byl-mkanyky-chrkhy',
  'byl-mkanyky-znjyry',
  'tractor',
]);

type Spec = {
  key: string;
  label: string;
  value: string;
  icon: LucideIcon;
};

function formatNumber(value: number): string {
  return value.toLocaleString('fa-IR');
}

export function getListingSpecs(listing: Listing): Spec[] {
  const isMachinery = !!listing.category_slug && MACHINERY_CATEGORIES.has(listing.category_slug);
  const specs: Spec[] = [];

  if (listing.year) {
    specs.push({
      key: 'year',
      label: 'سال ساخت',
      value: toPersianNumber(listing.year),
      icon: CalendarDays,
    });
  }

  if (listing.mileage != null) {
    const value = listing.mileage === 0
      ? 'صفر'
      : `${formatNumber(listing.mileage)} ${isMachinery ? 'ساعت' : 'کیلومتر'}`;
    specs.push({
      key: 'mileage',
      label: isMachinery ? 'ساعت کارکرد' : 'کارکرد',
      value,
      icon: Gauge,
    });
  }

  if (listing.gearbox) {
    specs.push({
      key: 'gearbox',
      label: 'گیربکس',
      value: listing.gearbox,
      icon: Cog,
    });
  }

  if (listing.fuel_type) {
    specs.push({
      key: 'fuel',
      label: 'سوخت',
      value: listing.fuel_type,
      icon: Fuel,
    });
  }

  if (listing.color) {
    specs.push({
      key: 'color',
      label: 'رنگ',
      value: listing.color,
      icon: Palette,
    });
  }

  return specs;
}

const COLUMN_CLASSES: Record<number, string> = {
  1: 'grid-cols-1',
  2: 'grid-cols-2',
  3: 'grid-cols-3',
  4: 'grid-cols-4',
};

/**
 * Compact technical strip used on search cards. Only the fields the listing
 * API actually returns are rendered; missing values simply collapse.
 */
export function ListingSpecs({
  listing,
  max = 3,
  className,
}: {
  listing: Listing;
  max?: number;
  className?: string;
}) {
  const specs = getListingSpecs(listing).slice(0, max);
  if (!specs.length) return null;

  return (
    <div
      className={cn(
        'grid overflow-hidden rounded-xl border border-border-subtle bg-surface-2/25',
        COLUMN_CLASSES[specs.length] || 'grid-cols-3',
        className,
      )}
    >
      {specs.map((spec, index) => {
        const SpecIcon = spec.icon;
        return (
          <div
            key={spec.key}
            className={cn('min-w-0 px-2.5 py-2', index > 0 && 'border-s border-border-subtle')}
          >
            <span className="flex items-center gap-1 text-[9px] text-muted-foreground">
              <SpecIcon className="h-3 w-3 shrink-0" />
              <span className="truncate">{spec.label}</span>
            </span>
            <b
              className="mt-0.5 block text-[11px] font-semibold leading-4 tabular-nums text-foreground"
              title={spec.value}
            >
              {spec.value}
            </b>
          </div>
        );
      })}
    </div>
  );
}
