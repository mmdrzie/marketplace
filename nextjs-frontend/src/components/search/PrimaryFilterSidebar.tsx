'use client';

import { useMemo } from 'react';
import { RotateCcw, SlidersHorizontal } from 'lucide-react';
import { GlassSelect } from '@/components/common/GlassSelect';
import { SearchableSelect } from '@/components/common/SearchableSelect';
import { getBrandsByCategory, getModelsByBrand } from '@/lib/taxonomy';
import { cn } from '@/lib/utils';
import type { Category } from '@/types';
import {
  findCategory,
  PRICE_PRESETS,
  SUBCAT_LABEL,
  type Filters,
} from './FilterPanel';

type ProvinceOption = {
  id: number;
  name: string;
  cities: Array<{ id: number; name: string }>;
};

interface PrimaryFilterSidebarProps {
  filters: Filters;
  onFilterChange: (filters: Filters) => void;
  onResetPrimary: () => void;
  categories: Category[];
  provinces: ProvinceOption[];
  primaryCount: number;
}

const PRICE_OPTIONS = PRICE_PRESETS.filter((option) => option.value !== '__custom__');

function Section({
  title,
  children,
  aside,
}: {
  title: string;
  children: React.ReactNode;
  aside?: React.ReactNode;
}) {
  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-[10.5px] font-bold text-muted-foreground">{title}</h3>
        {aside}
      </div>
      {children}
    </section>
  );
}

export function PrimaryFilterSidebar({
  filters,
  onFilterChange,
  onResetPrimary,
  categories,
  provinces,
  primaryCount,
}: PrimaryFilterSidebarProps) {
  const selectedSubcats = useMemo(
    () => new Set(filters.subcategories ? filters.subcategories.split(',').filter(Boolean) : []),
    [filters.subcategories],
  );
  const selectedCategory = filters.category ? findCategory(filters.category, categories) : null;
  const selectedProvince = provinces.find((province) => province.id === Number(filters.province_id));
  const cities = selectedProvince?.cities ?? [];
  const brands = getBrandsByCategory(filters.category || undefined);
  const models = getModelsByBrand(filters.brand, filters.category || undefined);

  const toggleSubcat = (slug: string) => {
    const next = new Set(selectedSubcats);
    if (next.has(slug)) next.delete(slug);
    else next.add(slug);
    onFilterChange({ ...filters, subcategories: Array.from(next).join(',') });
  };

  return (
    <aside className="hidden lg:block">
      <div className="glass scrollbar-dropdown sticky top-28 max-h-[calc(100vh-8.5rem)] overflow-y-auto overscroll-contain rounded-3xl border border-border-subtle p-4">
        {/* header */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-primary/20 bg-primary/10 text-primary">
              <SlidersHorizontal className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-foreground">فیلترهای اولیه</h2>
              <p className="mt-0.5 truncate text-[9.5px] text-muted-foreground">جستجو را دقیق‌تر کنید</p>
            </div>
          </div>
          {primaryCount > 0 ? (
            <span className="chrome-surface flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full bg-primary px-1.5 text-[10px] font-bold text-primary-foreground">
              {primaryCount.toLocaleString('fa-IR')}
            </span>
          ) : null}
        </div>

        {primaryCount > 0 && (
          <button
            type="button"
            onClick={onResetPrimary}
            className="mt-2.5 inline-flex items-center gap-1 text-[10px] font-medium text-muted-foreground transition-colors hover:text-destructive"
          >
            <RotateCcw className="h-3 w-3" />
            پاک کردن فیلترهای اولیه
          </button>
        )}

        {/* primary filters */}
        <div className="mt-4 space-y-4">
          <Section title="دسته‌بندی">
            <GlassSelect
              value={filters.category}
              onChange={(value) =>
                onFilterChange({
                  ...filters,
                  category: value,
                  subcategories: '',
                  brand: '',
                  model: '',
                  attributeFilters: {},
                })
              }
              options={categories
                .filter((category) => category.slug !== 'parts')
                .map((category) => ({ value: category.slug, label: category.name }))}
              placeholder="همه دسته‌بندی‌ها"
            />
            {selectedCategory?.children?.length ? (
              <div className="pt-0.5">
                <span className="text-[9px] text-muted-foreground">
                  {SUBCAT_LABEL[filters.category] || 'زیردسته'}
                </span>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {selectedCategory.children.map((child) => {
                    const active = selectedSubcats.has(child.slug);
                    return (
                      <button
                        key={child.slug}
                        type="button"
                        onClick={() => toggleSubcat(child.slug)}
                        className={cn(
                          'rounded-lg px-2 py-1 text-[10px] font-medium transition-all',
                          active
                            ? 'chrome-surface bg-primary text-primary-foreground shadow-sm'
                            : 'bg-muted text-muted-foreground hover:bg-muted/80',
                        )}
                      >
                        {child.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <p className="text-[9.5px] leading-5 text-muted-foreground">
                {selectedCategory ? 'این دسته زیرشاخه ندارد.' : 'برای دیدن زیردسته‌ها یک دسته انتخاب کنید.'}
              </p>
            )}
          </Section>

          <div className="border-t border-border-subtle pt-4">
            <Section title="برند و مدل">
              <div className="grid grid-cols-2 gap-2">
                <SearchableSelect
                  value={filters.brand}
                  onChange={(value) => onFilterChange({ ...filters, brand: value, model: '' })}
                  options={brands.map((brand) => ({ value: brand, label: brand }))}
                  placeholder="همه برندها"
                  searchPlaceholder="جستجوی برند..."
                />
                <SearchableSelect
                  value={filters.model}
                  onChange={(value) => onFilterChange({ ...filters, model: value })}
                  options={models.map((model) => ({ value: model, label: model }))}
                  placeholder="همه مدل‌ها"
                  searchPlaceholder="جستجوی مدل..."
                  disabled={!filters.brand}
                />
              </div>
            </Section>
          </div>

          <div className="border-t border-border-subtle pt-4">
            <Section title="محدوده قیمت" aside={<span className="text-[9px] font-medium text-muted-foreground">تومان</span>}>
              <div className="grid grid-cols-2 gap-2">
                <GlassSelect
                  value={filters.price_min}
                  onChange={(value) => onFilterChange({ ...filters, price_min: value })}
                  options={PRICE_OPTIONS}
                  placeholder="از قیمت"
                />
                <GlassSelect
                  value={filters.price_max}
                  onChange={(value) => onFilterChange({ ...filters, price_max: value })}
                  options={PRICE_OPTIONS}
                  placeholder="تا قیمت"
                />
              </div>
            </Section>
          </div>

          <div className="border-t border-border-subtle pt-4">
            <Section title="موقعیت">
              <div className="grid grid-cols-2 gap-2">
                <GlassSelect
                  value={filters.province_id}
                  onChange={(value) => onFilterChange({ ...filters, province_id: value, city_id: '' })}
                  options={provinces.map((province) => ({ value: String(province.id), label: province.name }))}
                  placeholder="همه استان‌ها"
                />
                <GlassSelect
                  value={filters.city_id}
                  onChange={(value) => onFilterChange({ ...filters, city_id: value })}
                  options={cities.map((city) => ({ value: String(city.id), label: city.name }))}
                  placeholder="همه شهرها"
                  disabled={!filters.province_id}
                />
              </div>
            </Section>
          </div>

          <div className="flex gap-1.5 border-t border-border-subtle pt-4">
            {[
              { key: 'has_photo' as const, label: 'عکس دار' },
              { key: 'has_price' as const, label: 'قیمت دار' },
            ].map((option) => (
              <button
                key={option.key}
                type="button"
                onClick={() =>
                  onFilterChange({ ...filters, [option.key]: filters[option.key] === '1' ? '' : '1' })
                }
                className={cn(
                  'flex-1 rounded-lg px-2 py-1.5 text-[10px] font-medium transition-all',
                  filters[option.key] === '1'
                    ? 'chrome-surface bg-primary text-primary-foreground shadow-sm'
                    : 'bg-muted text-muted-foreground hover:bg-muted/80',
                )}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </aside>
  );
}
