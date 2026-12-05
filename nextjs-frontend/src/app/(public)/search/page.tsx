'use client';

import { useEffect, useMemo, useRef, useState, useCallback, useSyncExternalStore } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import api from '@/lib/api';
import { queryKeys } from '@/lib/queryKeys';
import { SearchBar } from '@/components/search/SearchBar';
import { FilterPanel } from '@/components/search/FilterPanel';
import { SortSelect } from '@/components/search/SortSelect';
import { ListingCard } from '@/components/listing/ListingCard';
import { FeaturedListingCard } from '@/components/search/FeaturedListingCard';
import { PrimaryFilterSidebar } from '@/components/search/PrimaryFilterSidebar';
import { SearchMarketPulse } from '@/components/search/SearchMarketPulse';
import { EmptyState } from '@/components/common/EmptyState';
import { SmartAlert } from '@/components/common/SmartAlert';
import { SkeletonListings } from '@/components/common/Skeleton';
import { GlassSelect } from '@/components/common/GlassSelect';
import { useSearchInfinite } from '@/hooks/useSearch';
import { useDebounce } from '@/hooks/useDebounce';
import { ICON_PATHS } from '@/lib/icons';
import { cn } from '@/lib/utils';
import type { Listing } from '@/types';

const GLOBE_PATH = 'M12 2a10 10 0 100 20 10 10 0 000-20z M2 12h20M12 2a15.3 15.3 0 014 10 15.3 15.3 0 01-4 10 15.3 15.3 0 01-4-10 15.3 15.3 0 014-10z';

const POPULAR_SEARCHES = ['لودر کوماتسو', 'تراکتور مسی فرگوسن', 'پژو ۲۰۷', 'کامیون فوتون'];

const Icon = ({ d, className = 'h-5 w-5' }: { d: string; className?: string }) => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <path d={d} />
  </svg>
);

type Filters = {
  category: string;
  subcategories: string;
  province_id: string;
  city_id: string;
  sort: string;
  brand: string;
  model: string;
  year_from: string;
  year_to: string;
  price_min: string;
  price_max: string;
  seller_type: string;
  mileage_from: string;
  mileage_to: string;
  mileage_zero: string;
  gearbox: string;
  has_photo: string;
  has_price: string;
  color: string;
  fuel_type: string;
  special_case: string;
  body_condition: string;
  cylinders: string;
  drivetrain: string;
  attributeFilters: Record<string, string>;
};

const DEFAULT_FILTERS: Filters = {
  category: '', subcategories: '', province_id: '', city_id: '', sort: 'newest',
  brand: '', model: '', year_from: '', year_to: '',
  price_min: '', price_max: '', attributeFilters: {},
  seller_type: '', mileage_from: '', mileage_to: '', mileage_zero: '',
  gearbox: '', has_photo: '', has_price: '', color: '',
  fuel_type: '', special_case: '', body_condition: '',
  cylinders: '', drivetrain: '',
};

const ATTR_LABELS: Record<string, string> = {
  origin: 'وارداتی',
  import_country: 'کشور مبدأ',
};

type CategoryNode = { slug: string; name?: string; children?: CategoryNode[] };

function findDeep(cat: CategoryNode, slug: string): { slug: string; name: string } | null {
  if (cat.slug === slug) return { slug: cat.slug, name: cat.name || slug };
  if (!cat.children) return null;
  for (const child of cat.children) {
    const found = findDeep(child, slug);
    if (found) return found;
  }
  return null;
}

function findCategoryNode(cats: CategoryNode[], slug: string): CategoryNode | null {
  for (const cat of cats) {
    if (cat.slug === slug) return cat;
    const child = cat.children ? findCategoryNode(cat.children, slug) : null;
    if (child) return child;
  }
  return null;
}

/** Top-level categories have no listings of their own; include every branch. */
function collectCategorySlugs(cat: CategoryNode): string[] {
  return [cat.slug, ...(cat.children ?? []).flatMap(collectCategorySlugs)];
}

function parseFiltersFromParams(sp: URLSearchParams): Filters {
  const attr: Record<string, string> = {};
  for (const key of ['origin', 'import_country']) {
    const value = sp.get(key);
    if (value) attr[key] = value;
  }
  const rawCat = sp.get('category') || '';
  const rawSub = sp.get('subcategories') || '';
  const hasCommas = rawCat.includes(',');
  return {
    category: hasCommas && !rawSub ? '' : rawCat,
    subcategories: hasCommas && !rawSub ? rawCat : rawSub,
    province_id: sp.get('province') || '',
    city_id: sp.get('city_id') || '',
    sort: sp.get('sort') || 'newest',
    brand: sp.get('brand') || '',
    model: sp.get('model') || '',
    year_from: sp.get('year_from') || '',
    year_to: sp.get('year_to') || '',
    price_min: sp.get('price_min') || '',
    price_max: sp.get('price_max') || '',
    seller_type: sp.get('seller_type') || '',
    mileage_from: sp.get('mileage_from') || '',
    mileage_to: sp.get('mileage_to') || '',
    mileage_zero: sp.get('mileage_zero') || '',
    gearbox: sp.get('gearbox') || '',
    has_photo: sp.get('has_photo') || '',
    has_price: sp.get('has_price') || '',
    color: sp.get('color') || '',
    fuel_type: sp.get('fuel_type') || '',
    special_case: sp.get('special_case') || '',
    body_condition: sp.get('body_condition') || '',
    cylinders: sp.get('cylinders') || '',
    drivetrain: sp.get('drivetrain') || '',
    attributeFilters: attr,
  };
}

/** The filter UI works in Toman; the API stores and filters in Rial. */
function tomanToRial(value: string): number | undefined {
  const amount = Number(value);
  return Number.isFinite(amount) && amount > 0 ? Math.round(amount * 10) : undefined;
}

function filtersToParams(filters: Filters, query: string, categories: CategoryNode[]): Record<string, unknown> {
  let cat = filters.subcategories || filters.category || undefined;
  if (!filters.subcategories && filters.category && categories.length) {
    const node = findCategoryNode(categories, filters.category);
    if (node?.children?.length) cat = collectCategorySlugs(node).join(',');
  }
  return {
    q: query || undefined,
    category: cat,
    province: filters.province_id || undefined,
    city_id: filters.city_id || undefined,
    brand: filters.brand || undefined,
    model: filters.model || undefined,
    year_from: filters.year_from || undefined,
    year_to: filters.year_to || undefined,
    price_min: tomanToRial(filters.price_min),
    price_max: tomanToRial(filters.price_max),
    seller_type: filters.seller_type || undefined,
    mileage_from: filters.mileage_from || undefined,
    mileage_to: filters.mileage_to || undefined,
    mileage_zero: filters.mileage_zero || undefined,
    gearbox: filters.gearbox || undefined,
    has_photo: filters.has_photo || undefined,
    has_price: filters.has_price || undefined,
    color: filters.color || undefined,
    fuel_type: filters.fuel_type || undefined,
    special_case: filters.special_case || undefined,
    body_condition: filters.body_condition || undefined,
    cylinders: filters.cylinders || undefined,
    drivetrain: filters.drivetrain || undefined,
    sort: filters.sort,
    per_page: 12,
    ...filters.attributeFilters,
  };
}

function formatCompactPrice(price: number): string {
  const toman = Math.floor(price / 10);
  if (toman >= 1_000_000_000) {
    return `${(toman / 1_000_000_000).toLocaleString('fa-IR', { maximumFractionDigits: 1 })} میلیارد تومان`;
  }
  if (toman >= 1_000_000) {
    return `${(toman / 1_000_000).toLocaleString('fa-IR', { maximumFractionDigits: 0 })} میلیون تومان`;
  }
  return `${toman.toLocaleString('fa-IR')} تومان`;
}

export default function SearchPage() {
  const sp = useSearchParams();
  const router = useRouter();

  const [query, setQuery] = useState(sp.get('q') || '');
  const [showFilter, setShowFilter] = useState(false);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [isSearchSaved, setIsSearchSaved] = useState(false);
  const [filters, setFilters] = useState<Filters>(() => parseFiltersFromParams(sp));
  const sentinelRef = useRef<HTMLDivElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const filterDialogRef = useRef<HTMLDivElement>(null);
  const [showAdvancedFab, setShowAdvancedFab] = useState(false);
  /* Portals need the DOM; this also lets AnimatePresence play the close animation. */
  const hydrated = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );

  const debouncedQuery = useDebounce(query, 300);

  const { data: apiCategories } = useQuery({
    queryKey: queryKeys.categories.all,
    queryFn: async () => (await api.get('/categories')).data.data,
    retry: 1,
    staleTime: 300000,
  });
  const { data: apiProvinces } = useQuery({
    queryKey: queryKeys.categories.provinces,
    queryFn: async () => (await api.get('/provinces')).data.data as Array<{ id: number; name: string; slug: string; cities: Array<{ id: number; name: string }> }>,
    retry: 2,
    staleTime: 300000,
  });

  const categories = apiCategories ?? [];
  const provinces = apiProvinces ?? [];

  const searchParams = filtersToParams(filters, debouncedQuery, categories);
  const {
    data,
    isLoading,
    isError,
    isFetching,
    isFetchingNextPage,
    hasNextPage,
    fetchNextPage,
    refetch,
  } = useSearchInfinite(searchParams);

  const results = useMemo<Listing[]>(
    () => data?.pages.flatMap((page) => page.data) ?? [],
    [data],
  );
  const total = data?.pages[0]?.meta?.total ?? 0;
  const loadedCount = results.length;
  const featured = results[0];
  const listResults = results.slice(1);

  const marketStats = useMemo(() => {
    const prices = results
      .map((listing) => Number(listing.price))
      .filter((price) => Number.isFinite(price) && price > 0);
    const sellers = new Set(results.map((listing) => listing.seller_name).filter(Boolean));
    const verifiedSellers = new Set(
      results
        .filter((listing) => listing.seller_verified)
        .map((listing) => listing.seller_name)
        .filter(Boolean),
    );
    return {
      averagePrice: prices.length ? prices.reduce((sum, price) => sum + price, 0) / prices.length : null,
      lowestPrice: prices.length ? Math.min(...prices) : null,
      totalViews: results.reduce((sum, listing) => sum + (Number(listing.views) || 0), 0),
      sellerCount: sellers.size,
      verifiedSellerCount: verifiedSellers.size,
    };
  }, [results]);

  const { averagePrice, lowestPrice, totalViews, sellerCount, verifiedSellerCount } = marketStats;

  /* URL stays shareable, but pagination is not part of it anymore. */
  useEffect(() => {
    const params = new URLSearchParams();
    if (debouncedQuery) params.set('q', debouncedQuery);
    if (filters.category) params.set('category', filters.category);
    if (filters.subcategories) params.set('subcategories', filters.subcategories);
    if (filters.province_id) params.set('province', filters.province_id);
    if (filters.city_id) params.set('city_id', filters.city_id);
    if (filters.sort !== 'newest') params.set('sort', filters.sort);
    if (filters.brand) params.set('brand', filters.brand);
    if (filters.model) params.set('model', filters.model);
    if (filters.year_from) params.set('year_from', filters.year_from);
    if (filters.year_to) params.set('year_to', filters.year_to);
    if (filters.price_min) params.set('price_min', filters.price_min);
    if (filters.price_max) params.set('price_max', filters.price_max);
    if (filters.seller_type) params.set('seller_type', filters.seller_type);
    if (filters.mileage_from) params.set('mileage_from', filters.mileage_from);
    if (filters.mileage_to) params.set('mileage_to', filters.mileage_to);
    if (filters.mileage_zero) params.set('mileage_zero', filters.mileage_zero);
    if (filters.gearbox) params.set('gearbox', filters.gearbox);
    if (filters.has_photo) params.set('has_photo', filters.has_photo);
    if (filters.has_price) params.set('has_price', filters.has_price);
    if (filters.color) params.set('color', filters.color);
    if (filters.fuel_type) params.set('fuel_type', filters.fuel_type);
    if (filters.special_case) params.set('special_case', filters.special_case);
    if (filters.body_condition) params.set('body_condition', filters.body_condition);
    if (filters.cylinders) params.set('cylinders', filters.cylinders);
    if (filters.drivetrain) params.set('drivetrain', filters.drivetrain);
    Object.entries(filters.attributeFilters).forEach(([key, value]) => {
      if (value) params.set(key, value);
    });
    const qs = params.toString();
    router.replace(qs ? `/search?${qs}` : '/search', { scroll: false });
  }, [debouncedQuery, filters, router]);

  /* Homepage category redirects can arrive as comma-separated subcategories. */
  useEffect(() => {
    if (!apiCategories?.length) return;
    if (!filters.subcategories || filters.category) return;
    const slugs = filters.subcategories.split(',');
    for (const top of apiCategories) {
      const childSlugs = (top.children ?? []).map((c: { slug: string }) => c.slug);
      if (slugs.some((s: string) => childSlugs.includes(s))) {
        // Normalize URL state coming from the homepage category links.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setFilters((prev) => ({ ...prev, category: top.slug }));
        break;
      }
    }
  }, [apiCategories, filters.subcategories, filters.category]);

  const updateFilters = useCallback((newFilters: Filters) => {
    setFilters(newFilters);
  }, []);

  const resetPrimaryFilters = useCallback(() => {
    setFilters((prev) => ({
      ...prev,
      category: '',
      subcategories: '',
      brand: '',
      model: '',
      province_id: '',
      city_id: '',
      price_min: '',
      price_max: '',
      has_photo: '',
      has_price: '',
    }));
  }, []);

  const primaryFilterCount = useMemo(() => {
    const subcategories = filters.subcategories.split(',').filter(Boolean).length;
    return (
      [
        filters.category,
        filters.brand,
        filters.model,
        filters.province_id,
        filters.city_id,
        filters.price_min,
        filters.price_max,
        filters.has_photo,
        filters.has_price,
      ].filter(Boolean).length + subcategories
    );
  }, [filters]);

  const averageLabel = averagePrice ? formatCompactPrice(averagePrice) : '—';
  const lowestLabel = lowestPrice ? formatCompactPrice(lowestPrice) : '—';
  const sellerMetric = verifiedSellerCount || sellerCount;
  const sellerMetricLabel = verifiedSellerCount ? 'فروشنده تأییدشده' : 'فروشنده';

  /* Infinite scroll sentinel. */
  useEffect(() => {
    const node = sentinelRef.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting) && hasNextPage && !isFetchingNextPage) {
          void fetchNextPage();
        }
      },
      { rootMargin: '520px 0px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  /* Once the result box leaves the viewport, the advanced-filter action becomes
     a floating button at the bottom — the same pattern as mobile. */
  useEffect(() => {
    const node = toolbarRef.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      ([entry]) => setShowAdvancedFab(!entry.isIntersecting && entry.boundingClientRect.top < 0),
      { threshold: 0, rootMargin: '-96px 0px 0px 0px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  /* Modal scroll lock, focus trap and focus restoration. */
  useEffect(() => {
    if (!showFilter) return;
    const previousOverflow = document.body.style.overflow;
    const previousFocus = document.activeElement as HTMLElement | null;
    document.body.style.overflow = 'hidden';
    filterDialogRef.current?.focus();

    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setShowFilter(false);
        return;
      }
      if (event.key !== 'Tab') return;
      const focusables = filterDialogRef.current?.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])',
      );
      if (!focusables?.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (event.shiftKey && (document.activeElement === first || document.activeElement === filterDialogRef.current)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKey);
      previousFocus?.focus?.();
    };
  }, [showFilter]);

  const categoryLabel = categories?.find(
    (c: { slug: string; name: string }) => c.slug === filters.category,
  )?.name;

  const provinceLabel = provinces?.find(
    (p: { id: number; name: string }) => String(p.id) === filters.province_id,
  )?.name;

  const subcatNames = useMemo(() => {
    if (!filters.subcategories || !apiCategories) return [];
    const slugs = filters.subcategories.split(',');
    return slugs.map((slug) => {
      for (const top of apiCategories) {
        const found = findDeep(top, slug);
        if (found) return { slug, name: found.name };
      }
      return { slug, name: slug };
    });
  }, [filters.subcategories, apiCategories]);

  const activeFilters = useMemo(() => {
    const labels: Record<string, string> = {
      seller_type: 'نوع فروشنده',
      mileage_zero: 'صفر کیلومتر',
      gearbox: 'گیربکس',
      has_photo: 'عکس دار',
      has_price: 'قیمت دار',
      color: 'رنگ',
    };
    return [
      filters.brand && { key: 'brand', label: filters.brand },
      filters.model && { key: 'model', label: filters.model },
      filters.year_from && { key: 'year_from', label: `از ${filters.year_from}` },
      filters.year_to && { key: 'year_to', label: `تا ${filters.year_to}` },
      filters.price_min && { key: 'price_min', label: `قیمت از ${Number(filters.price_min).toLocaleString('fa-IR')} تومان` },
      filters.price_max && { key: 'price_max', label: `قیمت تا ${Number(filters.price_max).toLocaleString('fa-IR')} تومان` },
      filters.category && { key: 'category', label: categoryLabel || filters.category },
      filters.province_id && { key: 'province_id', label: `استان: ${provinceLabel || filters.province_id}` },
      filters.seller_type && { key: 'seller_type', label: `${labels.seller_type}: ${filters.seller_type === 'personal' ? 'شخصی' : 'نمایشگاه'}` },
      filters.mileage_zero && { key: 'mileage_zero', label: labels.mileage_zero },
      filters.mileage_from && { key: 'mileage_from', label: `کارکرد از ${Number(filters.mileage_from).toLocaleString('fa-IR')}` },
      filters.mileage_to && { key: 'mileage_to', label: `کارکرد تا ${Number(filters.mileage_to).toLocaleString('fa-IR')}` },
      filters.gearbox && { key: 'gearbox', label: `${labels.gearbox}: ${filters.gearbox === 'automatic' ? 'اتوماتیک' : 'دنده‌ای'}` },
      filters.has_photo && { key: 'has_photo', label: labels.has_photo },
      filters.has_price && { key: 'has_price', label: labels.has_price },
      filters.color && { key: 'color', label: `${labels.color}: ${filters.color}` },
      filters.fuel_type && { key: 'fuel_type', label: `سوخت: ${filters.fuel_type}` },
      filters.special_case && { key: 'special_case', label: `ویژه: ${filters.special_case}` },
      filters.body_condition && { key: 'body_condition', label: `بدنه: ${filters.body_condition}` },
      filters.cylinders && { key: 'cylinders', label: filters.cylinders },
      filters.drivetrain && { key: 'drivetrain', label: `دیفرانسیل: ${filters.drivetrain}` },
      ...subcatNames.map((s) => ({ key: `subcat:${s.slug}`, label: s.name })),
      ...Object.entries(filters.attributeFilters)
        .filter(([, value]) => value)
        .map(([key, value]) => ({
          key: `attr:${key}`,
          label: `${ATTR_LABELS[key] || key}: ${value}`,
        })),
    ].filter(Boolean) as { key: string; label: string }[];
  }, [filters, categoryLabel, provinceLabel, subcatNames]);

  const removeFilter = (key: string) => {
    if (key === 'category') {
      // A subcategory cannot survive on its own; clear the whole branch.
      updateFilters({ ...filters, category: '', subcategories: '' });
      return;
    }
    if (key.startsWith('subcat:')) {
      const slug = key.slice(7);
      const next = filters.subcategories.split(',').filter((item) => item !== slug).join(',');
      updateFilters({ ...filters, subcategories: next });
      return;
    }
    if (key.startsWith('attr:')) {
      const attrKey = key.slice(5);
      const next = { ...filters.attributeFilters };
      delete next[attrKey];
      updateFilters({ ...filters, attributeFilters: next });
      return;
    }
    updateFilters({ ...filters, [key]: '' });
  };

  const toggleSavedSearch = () => setIsSearchSaved((saved) => !saved);

  const emptyState = (
    <div className="glass rounded-3xl border border-border-subtle px-6 py-20 text-center">
      <EmptyState
        icon="search"
        title="نتیجه‌ای یافت نشد"
        description="عبارت جستجو یا فیلترهای خود را تغییر دهید"
      />
      <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
        <button type="button" className="btn btn-glass" onClick={() => updateFilters(DEFAULT_FILTERS)}>
          پاک کردن فیلترها
        </button>
        <Link href="/ai" className="btn btn-primary">
          پرسش از دستیار
        </Link>
      </div>
    </div>
  );

  const filterModal = (
    <AnimatePresence>
      {showFilter && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[100] flex items-end justify-center md:items-center md:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="فیلترهای پیشرفته"
        >
          <div
            className="absolute inset-0 bg-overlay backdrop-blur-md"
            onClick={() => setShowFilter(false)}
          />
          <motion.div
            ref={filterDialogRef}
            tabIndex={-1}
            initial={{ opacity: 0, y: 24, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 24, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 320, damping: 30 }}
            className="glass-strong relative flex max-h-[92dvh] w-full max-w-5xl flex-col overflow-hidden rounded-t-3xl border border-glass-border shadow-2xl outline-none md:max-h-[88dvh] md:rounded-3xl"
          >
            <div className="flex shrink-0 items-center justify-between gap-4 border-b border-border-subtle bg-background/70 px-5 py-4 backdrop-blur-xl">
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-primary/20 bg-primary/10 text-primary">
                  <Icon d={ICON_PATHS.filter} className="h-5 w-5" />
                </span>
                <div className="min-w-0">
                  <h2 className="text-sm font-bold text-foreground md:text-base">فیلترهای پیشرفته</h2>
                  <p className="mt-0.5 text-[10px] text-muted-foreground">همه گزینه‌های بازار، یک‌جا</p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <span className="flex h-6 min-w-6 items-center justify-center rounded-full bg-primary px-2 text-[10px] font-bold text-primary-foreground">
                  {activeFilters.length.toLocaleString('fa-IR')}
                </span>
                <button
                  type="button"
                  onClick={() => setShowFilter(false)}
                  className="btn-icon h-9 w-9"
                  aria-label="بستن فیلترها"
                >
                  <Icon d={ICON_PATHS.close} className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 md:p-6">
              <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_280px]">
                <FilterPanel
                  filters={filters}
                  onFilterChange={updateFilters}
                  categories={categories}
                  provinces={provinces}
                  showHeader={false}
                />

                <aside className="space-y-4">
                  <div className="rounded-2xl border border-border-subtle bg-surface-2/30 p-4">
                    <div className="mb-3 flex items-center gap-2">
                      <Icon d={GLOBE_PATH} className="h-4 w-4 text-primary" />
                      <span className="text-xs font-bold text-muted-foreground">وارداتی</span>
                    </div>
                    <div className="space-y-3">
                      <GlassSelect
                        value={filters.attributeFilters.origin || ''}
                        onChange={(value) => updateFilters({ ...filters, attributeFilters: { ...filters.attributeFilters, origin: value } })}
                        options={[
                          { value: 'وارداتی (طرح نوین)', label: 'وارداتی (طرح نوین)' },
                          { value: 'وارداتی (شمال)', label: 'وارداتی (شمال)' },
                          { value: 'وارداتی (منطقه آزاد)', label: 'وارداتی (منطقه آزاد)' },
                          { value: 'وارداتی (تهران)', label: 'وارداتی (تهران)' },
                        ]}
                        placeholder="همه خودروها"
                      />
                      <GlassSelect
                        value={filters.attributeFilters.import_country || ''}
                        onChange={(value) => updateFilters({ ...filters, attributeFilters: { ...filters.attributeFilters, import_country: value } })}
                        options={['آلمان', 'ژاپن', 'کره جنوبی', 'چین', 'آمریکا', 'فرانسه', 'ایتالیا', 'انگلستان', 'سوئد', 'ترکیه', 'هند'].map((country) => ({ value: country, label: country }))}
                        placeholder="کشور مبدأ"
                      />
                    </div>
                  </div>

                  <div className="rounded-2xl border border-primary/15 bg-primary/5 p-4">
                    <div className="flex items-center gap-2 text-[11px] font-bold text-primary">
                      <span className="h-1.5 w-1.5 rounded-full bg-success motion-safe:animate-pulse" />
                      بینش بازار
                    </div>
                    <p className="mt-2 text-xs leading-6 text-muted-foreground">
                      میانگین قیمت نتایج فعلی{' '}
                      <b className="font-bold text-foreground">
                        {averagePrice ? formatCompactPrice(averagePrice) : '—'}
                      </b>{' '}
                      است.
                    </p>
                  </div>

                  <p className="px-1 text-[10px] leading-5 text-muted-foreground">
                    فیلترها به‌صورت زنده روی نتایج اعمال می‌شوند؛ برای بستن این پنجره دکمه «نمایش آگهی‌ها» را بزنید.
                  </p>
                </aside>
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-border-subtle bg-background/70 px-5 py-4 backdrop-blur-xl">
              <div className="text-xs text-muted-foreground">
                <b className="font-bold text-foreground">{total.toLocaleString('fa-IR')}</b> آگهی مطابق فیلترها
                {isFetching && <span className="mr-2 text-[10px] text-primary">در حال به‌روزرسانی…</span>}
              </div>
              <div className="flex w-full items-center gap-2 sm:w-auto">
                {activeFilters.length > 0 && (
                  <button
                    type="button"
                    onClick={() => updateFilters(DEFAULT_FILTERS)}
                    className="btn btn-glass flex-1 sm:flex-none"
                  >
                    پاک کردن همه
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowFilter(false)}
                  className="btn btn-primary min-w-40 flex-1 sm:flex-none"
                >
                  نمایش {total.toLocaleString('fa-IR')} آگهی
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  return (
    <div className="relative min-h-screen pb-24 text-foreground lg:pb-16">
      <div className="relative z-10 mx-auto max-w-7xl px-4 py-8 md:py-12">
        {/* ===== masthead ===== */}
        <div className="mb-6">
          <p className="mb-2 flex items-center gap-2 text-[11px] font-medium text-muted-foreground">
            <span className="h-1.5 w-1.5 rounded-full bg-primary ring-2 ring-primary/15" />
            بازار اختصاصی خودرو و ماشین‌آلات
          </p>
          <div className="flex items-start justify-between gap-4 md:items-end md:gap-5">
            <div className="min-w-0">
              <h1 className="text-3xl font-bold leading-tight text-foreground md:text-4xl">جستجو در بازار</h1>
              <p className="mt-2 flex items-center gap-2 text-sm text-muted-foreground">
                <span className="hidden h-px w-6 bg-primary/50 sm:block" />
                انتخاب‌های مطمئن از فروشندگان تأییدشده
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-3 md:items-end md:gap-5">
              <div className="hidden items-center gap-0 md:flex">
                <div className="px-4 first:ps-0">
                  <div className="text-xl font-bold tabular-nums text-foreground">{total.toLocaleString('fa-IR')}</div>
                  <div className="text-[10px] text-muted-foreground">آگهی فعال</div>
                </div>
                <div className="border-s border-border-subtle px-4">
                  <div className="text-xl font-bold tabular-nums text-foreground">{sellerMetric.toLocaleString('fa-IR')}</div>
                  <div className="text-[10px] text-muted-foreground">{sellerMetricLabel}</div>
                </div>
                <div className="border-s border-border-subtle px-4">
                  <div className="text-xl font-bold tabular-nums text-foreground">{activeFilters.length.toLocaleString('fa-IR')}</div>
                  <div className="text-[10px] text-muted-foreground">فیلتر فعال</div>
                </div>
              </div>

              <button
                type="button"
                onClick={toggleSavedSearch}
                aria-pressed={isSearchSaved}
                className={cn(
                  'btn shrink-0 rounded-full',
                  isSearchSaved ? 'btn-primary' : 'btn-glass',
                )}
              >
                <Icon d={ICON_PATHS.bell} className="h-4 w-4" />
                <span className="hidden sm:inline">{isSearchSaved ? 'ذخیره شد' : 'ذخیره جستجو'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* ===== search ===== */}
        <div className="mb-3 px-0.5">
          <SearchBar value={query} onChange={setQuery} />
        </div>

        {/* popular searches */}
        <div className="mb-4 flex items-center gap-2 overflow-x-auto pb-1">
          <span className="flex shrink-0 items-center gap-1 text-[10px] font-bold text-muted-foreground">
            <Icon d={ICON_PATHS.search} className="h-3.5 w-3.5" />
            پرجستجوها
          </span>
          {POPULAR_SEARCHES.map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setQuery(item)}
              className="shrink-0 rounded-full border border-border-subtle bg-surface-2/40 px-3 py-1.5 text-[10px] text-muted-foreground transition-colors hover:border-primary/30 hover:text-primary"
            >
              {item}
            </button>
          ))}
        </div>

        <div className="mb-4">
          <SmartAlert />
        </div>

        {/* ===== workspace ===== */}
        <div className="grid gap-5 lg:grid-cols-[300px_minmax(0,1fr)] xl:grid-cols-[320px_minmax(0,1fr)]">
          <PrimaryFilterSidebar
            filters={filters}
            onFilterChange={updateFilters}
            onResetPrimary={resetPrimaryFilters}
            categories={categories}
            provinces={provinces}
            primaryCount={primaryFilterCount}
          />

          <section className="min-w-0 self-start" aria-label="نتایج جستجو">
            {/* ===== results box: live border, glass, count + tools ===== */}
            <div ref={toolbarRef} className="glass relative mb-4 rounded-3xl border border-border-subtle px-3 py-3 md:px-4">
              <span className="pointer-events-none absolute inset-0 rounded-3xl bg-background/40 backdrop-blur-xl" aria-hidden="true" />
              <div className="relative flex flex-wrap items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="shrink-0">
                    <span className="text-xl font-bold tabular-nums text-foreground sm:text-2xl">{total.toLocaleString('fa-IR')}</span>
                    <span className="mr-1 text-sm text-muted-foreground">نتیجه</span>
                    {isFetching && !isFetchingNextPage && (
                      <span className="ms-2 inline-flex items-center gap-1 text-[9px] text-primary">
                        <span className="h-1.5 w-1.5 rounded-full bg-primary motion-safe:animate-pulse" />
                        در حال به‌روزرسانی
                      </span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1 sm:min-w-[180px] sm:flex-none">
                    <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-muted-foreground">
                      <span className="h-1.5 w-1.5 rounded-full bg-success motion-safe:animate-pulse" />
                      میانگین قیمت: <b className="font-semibold text-foreground">{averageLabel}</b>
                    </div>
                    {total > 0 && (
                      <div className="mt-1 flex items-center gap-2">
                        <div className="h-1 w-20 overflow-hidden rounded-full bg-surface-3">
                          <div className="h-full rounded-full bg-primary transition-[width] duration-300" style={{ width: `${Math.min(100, Math.round((loadedCount / total) * 100))}%` }} />
                        </div>
                        <span className="text-[9px] tabular-nums text-muted-foreground">
                          {loadedCount.toLocaleString('fa-IR')} از {total.toLocaleString('fa-IR')}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowFilter(true)}
                    className="btn btn-primary relative inline-flex shrink-0 rounded-full px-2.5 md:px-4"
                    aria-haspopup="dialog"
                    aria-label="فیلترهای پیشرفته"
                    aria-expanded={showFilter}
                  >
                    <Icon d={ICON_PATHS.filter} className="h-4 w-4" />
                    <span className="text-[10px] font-bold md:hidden">فیلترها</span>
                    <span className="hidden md:inline">فیلترهای پیشرفته</span>
                    {activeFilters.length > 0 && (
                      <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary-foreground px-1 text-[9px] font-bold text-primary md:static md:h-5 md:min-w-5 md:text-[10px]">
                        {activeFilters.length.toLocaleString('fa-IR')}
                      </span>
                    )}
                  </button>
                  <SortSelect
                    value={filters.sort}
                    onChange={(sort) => updateFilters({ ...filters, sort })}
                    className="w-[126px] shrink-0 sm:w-[150px]"
                  />
                  <div className="flex shrink-0 items-center gap-1 rounded-xl border border-border-subtle bg-surface-2/50 p-1">
                    <button
                      type="button"
                      onClick={() => setViewMode('grid')}
                      aria-label="نمایش گرید"
                      aria-pressed={viewMode === 'grid'}
                      className={cn('btn-icon h-8 w-8 rounded-lg', viewMode === 'grid' && 'border-primary/25 bg-primary/10 text-primary')}
                    >
                      <Icon d={ICON_PATHS.grid} className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode('list')}
                      aria-label="نمایش لیست"
                      aria-pressed={viewMode === 'list'}
                      className={cn('btn-icon h-8 w-8 rounded-lg', viewMode === 'list' && 'border-primary/25 bg-primary/10 text-primary')}
                    >
                      <Icon d={ICON_PATHS.list} className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            </div>

        {/* ===== active filters ===== */}
        {activeFilters.length > 0 && (
          <div className="mb-4 flex flex-wrap items-center gap-2">
            {activeFilters.map((chip) => (
              <button
                key={chip.key}
                type="button"
                onClick={() => removeFilter(chip.key)}
                className="flex items-center gap-2 rounded-full border border-primary/20 bg-primary/10 px-3 py-1.5 text-[11px] font-medium text-primary transition-colors hover:bg-primary/20"
              >
                {chip.label}
                <Icon d={ICON_PATHS.close} className="h-3 w-3" />
              </button>
            ))}
            <button
              type="button"
              onClick={() => updateFilters(DEFAULT_FILTERS)}
              className="px-2 text-[11px] text-muted-foreground transition-colors hover:text-destructive"
            >
              حذف همه
            </button>
          </div>
        )}

        <SearchMarketPulse
          results={total}
          loadedResults={loadedCount}
          sellers={sellerCount}
          averageLabel={averageLabel}
          lowestLabel={lowestLabel}
          views={totalViews}
        />

        {/* ===== results ===== */}
        {isLoading ? (
          <SkeletonListings count={8} className="grid-cols-1 gap-4 sm:grid-cols-2 md:gap-5 xl:grid-cols-3 2xl:grid-cols-4" />
        ) : isError ? (
          <div className="glass rounded-2xl p-12 text-center">
            <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl border border-destructive/20 bg-destructive/10">
              <Icon d={ICON_PATHS.alert} className="h-8 w-8 text-destructive" />
            </div>
            <h3 className="mb-1 text-lg font-bold text-foreground">خطا در جستجو</h3>
            <p className="mb-4 text-sm text-muted-foreground">مشکلی در دریافت نتایج پیش آمده است. دوباره تلاش کنید.</p>
            <button type="button" onClick={() => void refetch()} className="btn btn-primary">
              تلاش مجدد
            </button>
          </div>
        ) : results.length === 0 ? (
          emptyState
        ) : (
          <>
            {featured && <FeaturedListingCard listing={featured} />}

            {listResults.length > 0 && (
              viewMode === 'grid' ? (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:gap-5 xl:grid-cols-3 2xl:grid-cols-4">
                  {listResults.map((listing) => (
                    <ListingCard key={listing.id} listing={listing} layout="grid" />
                  ))}
                </div>
              ) : (
                <div className="flex flex-col gap-4">
                  {listResults.map((listing) => (
                    <ListingCard key={listing.id} listing={listing} layout="list" />
                  ))}
                </div>
              )
            )}

            <div ref={sentinelRef} className="h-2" aria-hidden="true" />

            {isFetchingNextPage && (
              <div className="py-6">
                <SkeletonListings count={4} className="grid-cols-1 gap-4 sm:grid-cols-2 md:gap-5 xl:grid-cols-3 2xl:grid-cols-4" />
              </div>
            )}

            {hasNextPage && !isFetchingNextPage && (
              <div className="flex justify-center py-6">
                <button type="button" onClick={() => void fetchNextPage()} className="btn btn-glass">
                  نمایش نتایج بیشتر
                </button>
              </div>
            )}

            {!hasNextPage && !isFetchingNextPage && (
              <div className="glass mt-2 rounded-2xl border border-border-subtle px-5 py-7 text-center">
                <div className="mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-full border border-primary/20 bg-primary/10 text-primary">
                  <Icon d={ICON_PATHS.check} className="h-5 w-5" />
                </div>
                <h3 className="text-sm font-bold text-foreground">به پایان این جستجو رسیدید</h3>
                <p className="mx-auto mt-1 max-w-md text-[11px] leading-6 text-muted-foreground">
                  همه {total.toLocaleString('fa-IR')} نتیجه این جستجو را دیدید. جستجو را ذخیره کنید تا آگهی‌های تازه را از دست ندهید.
                </p>
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={toggleSavedSearch}
                    aria-pressed={isSearchSaved}
                    className={cn('btn btn-sm', isSearchSaved ? 'btn-glass' : 'btn-primary')}
                  >
                    <Icon d={ICON_PATHS.bell} className="h-3.5 w-3.5" />
                    {isSearchSaved ? 'ذخیره شد' : 'ذخیره جستجو'}
                  </button>
                  <Link href="/ai" className="btn btn-glass btn-sm">
                    <Icon d={ICON_PATHS.message} className="h-3.5 w-3.5" />
                    پرسش از دستیار
                  </Link>
                </div>
              </div>
            )}
          </>
        )}
          </section>
        </div>

        {showAdvancedFab && (
          <div className="pointer-events-none fixed inset-x-0 bottom-32 z-40 flex justify-center md:bottom-8">
            <button
              type="button"
              onClick={() => setShowFilter(true)}
              className="btn btn-primary pointer-events-auto animate-fade-in-up rounded-full px-5 shadow-xl"
              aria-haspopup="dialog"
              aria-expanded={showFilter}
            >
              <Icon d={ICON_PATHS.filter} className="h-4 w-4" />
              <span className="hidden sm:inline">فیلترهای پیشرفته</span>
              <span className="sm:hidden">فیلترها</span>
              {activeFilters.length > 0 && (
                <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-background px-1 text-[10px] font-bold text-primary">
                  {activeFilters.length.toLocaleString('fa-IR')}
                </span>
              )}
            </button>
          </div>
        )}

        {hydrated ? createPortal(filterModal, document.body) : null}
      </div>
    </div>
  );
}
