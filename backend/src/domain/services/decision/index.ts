import { getDb } from '../../../config/database.js';
import { AppError } from '../../../errors.js';
import {
  DEFAULT_IMPORT_RATE_CARD,
  DEFAULT_TCO_ASSUMPTIONS,
  type ImportRateCard,
  type TcoAssumptions,
  clamp,
  dutyRate,
  importMultiplier,
  median,
  quantile,
  roundToman,
} from './rules.js';

export type DecisionListing = {
  id: number;
  slug: string;
  title: string;
  description?: string;
  priceToman: number;
  priceType: string;
  year: number | null;
  mileage: number | null;
  categoryId: number;
  categorySlug: string;
  categoryName: string;
  parentId: number | null;
  rootCategoryId: number;
  rootCategorySlug: string;
  rootCategoryName: string;
  provinceId: number | null;
  provinceSlug: string | null;
  provinceName: string | null;
  cityName: string | null;
  modelId: number;
  modelName: string | null;
  brandName: string | null;
  fuelType: string | null;
  gearbox: string | null;
  bodyCondition: string | null;
  color: string | null;
  primaryImage: string | null;
  views: number;
  isFeatured: boolean;
  publishedAt: string | null;
  createdAt: string | null;
  sold?: boolean;
  soldAt?: string | null;
  soldPriceToman?: number | null;
};

type Category = {
  id: number;
  name: string;
  slug: string;
  parentId: number | null;
  icon: string | null;
  sortOrder: number;
};

type Province = { id: number; name: string; slug: string };

const LISTINGS_SQL = `
  SELECT
    l.id, l.slug, l.title, l.description, l.price::text AS price, l.price_type,
    l.year, l.mileage, l.primary_image, l.views, l.is_featured, l.status,
    l.published_at, l.created_at, l.sold_at, l.sold_price::text AS sold_price,
    l.category_id, c.name AS category_name, c.slug AS category_slug, c.parent_id,
    l.province_id, p.slug AS province_slug, p.name AS province_name, ci.name AS city_name,
    l.vehicle_model_id AS model_id, vm.name AS model_name, b.name AS brand_name,
    la_attrs.fuel_type, la_attrs.gearbox, la_attrs.body_condition, la_attrs.color
  FROM listings l
  JOIN categories c ON c.id = l.category_id
  LEFT JOIN provinces p ON p.id = l.province_id
  LEFT JOIN cities ci ON ci.id = l.city_id
  LEFT JOIN vehicle_models vm ON vm.id = l.vehicle_model_id
  LEFT JOIN brands b ON b.id = vm.brand_id
  LEFT JOIN LATERAL (
    SELECT
      MAX(la.value) FILTER (WHERE a.name = 'gearbox') AS gearbox,
      MAX(la.value) FILTER (WHERE a.name = 'fuel_type') AS fuel_type,
      MAX(la.value) FILTER (WHERE a.name = 'color') AS color,
      MAX(la.value) FILTER (WHERE a.name = 'body_condition') AS body_condition
    FROM listing_attributes la
    JOIN attributes a ON a.id = la.attribute_id
    WHERE la.listing_id = l.id
  ) la_attrs ON true
  WHERE l.status = $1 AND l.deleted_at IS NULL AND l.price > 0
  ORDER BY l.published_at DESC NULLS LAST, l.created_at DESC
  LIMIT 2000
`;

function n(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function nOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function moneyFromIrr(value: unknown): number {
  return Math.round(n(value) / 10);
}

async function loadCategories(): Promise<Category[]> {
  const db = await getDb();
  const res = await db.query(
    `SELECT id, name, slug, parent_id, icon, sort_order
       FROM categories
      ORDER BY sort_order ASC, id ASC`,
  );
  return (res.rows as Array<Record<string, unknown>>).map((row) => ({
    id: n(row.id),
    name: String(row.name),
    slug: String(row.slug),
    parentId: row.parent_id == null ? null : n(row.parent_id),
    icon: row.icon == null ? null : String(row.icon),
    sortOrder: n(row.sort_order),
  }));
}

async function loadProvinces(): Promise<Province[]> {
  const db = await getDb();
  const res = await db.query(`SELECT id, name, slug FROM provinces ORDER BY sort_order ASC, id ASC`);
  return (res.rows as Array<Record<string, unknown>>).map((row) => ({
    id: n(row.id),
    name: String(row.name),
    slug: String(row.slug),
  }));
}

async function loadImportRateCard(): Promise<ImportRateCard> {
  try {
    const db = await getDb();
    const res = await db.query(
      `SELECT version, effective_from::text AS effective_from, duty_base, duty_over_2500_add,
              duty_over_3000_add, duty_diesel_add, duty_hybrid_sub, duty_electric,
              used_multiplier, vat_rate, clearance_toman, transport_toman,
              commercial_profit_rate, freezone_multiplier, north_multiplier, source_url, notes
         FROM import_rate_cards
        WHERE is_active = true
          AND effective_from <= CURRENT_DATE
          AND (effective_to IS NULL OR effective_to >= CURRENT_DATE)
        ORDER BY effective_from DESC
        LIMIT 1`,
    );
    const row = res.rows[0] as Record<string, unknown> | undefined;
    if (!row) return DEFAULT_IMPORT_RATE_CARD;
    return {
      version: String(row.version),
      effectiveFrom: String(row.effective_from),
      dutyBase: n(row.duty_base),
      dutyOver2500Add: n(row.duty_over_2500_add),
      dutyOver3000Add: n(row.duty_over_3000_add),
      dutyDieselAdd: n(row.duty_diesel_add),
      dutyHybridSub: n(row.duty_hybrid_sub),
      dutyElectric: n(row.duty_electric),
      usedMultiplier: n(row.used_multiplier),
      vatRate: n(row.vat_rate),
      clearanceToman: n(row.clearance_toman),
      transportToman: n(row.transport_toman),
      commercialProfitRate: n(row.commercial_profit_rate),
      freezoneMultiplier: n(row.freezone_multiplier),
      northMultiplier: n(row.north_multiplier),
      source: row.notes ? String(row.notes) : row.source_url ? String(row.source_url) : null,
    };
  } catch {
    return DEFAULT_IMPORT_RATE_CARD;
  }
}

async function loadTcoAssumptions(): Promise<TcoAssumptions> {
  try {
    const db = await getDb();
    const res = await db.query(
      `SELECT value, version, effective_from::text AS effective_from
         FROM market_assumptions
        WHERE key = 'tco'
        LIMIT 1`,
    );
    const row = res.rows[0] as Record<string, unknown> | undefined;
    if (!row) return DEFAULT_TCO_ASSUMPTIONS;
    const value = (row.value ?? {}) as Record<string, unknown>;
    const residual = Array.isArray(value.residualCurve)
      ? value.residualCurve.map((item) => n(item)).filter((item) => item > 0)
      : DEFAULT_TCO_ASSUMPTIONS.residualCurve;
    return {
      ...DEFAULT_TCO_ASSUMPTIONS,
      version: String(row.version),
      effectiveFrom: String(row.effective_from),
      years: n(value.years) || DEFAULT_TCO_ASSUMPTIONS.years,
      annualKm: n(value.annualKm) || DEFAULT_TCO_ASSUMPTIONS.annualKm,
      fuelPer100Km: n(value.fuelPer100Km) || DEFAULT_TCO_ASSUMPTIONS.fuelPer100Km,
      fuelPriceToman: n(value.fuelPriceToman) || DEFAULT_TCO_ASSUMPTIONS.fuelPriceToman,
      insuranceRate: n(value.insuranceRate) || DEFAULT_TCO_ASSUMPTIONS.insuranceRate,
      maintenanceRate: n(value.maintenanceRate) || DEFAULT_TCO_ASSUMPTIONS.maintenanceRate,
      taxRate: n(value.taxRate) || DEFAULT_TCO_ASSUMPTIONS.taxRate,
      residualCurve: residual.length ? residual : DEFAULT_TCO_ASSUMPTIONS.residualCurve,
    };
  } catch {
    return DEFAULT_TCO_ASSUMPTIONS;
  }
}

export type VehicleModelMetrics = {
  modelId: number;
  fuelL100Km: number | null;
  reliabilityScore: number | null;
  partsIndex: number | null;
  resaleIndex: number | null;
  safetyScore: number | null;
};

async function loadModelMetrics(modelIds?: number[]): Promise<Map<number, VehicleModelMetrics>> {
  const map = new Map<number, VehicleModelMetrics>();
  try {
    const db = await getDb();
    const res = await db.query(
      modelIds?.length
        ? `SELECT model_id, fuel_l_100km, reliability_score, parts_index, resale_index, safety_score
             FROM vehicle_model_metrics
            WHERE model_id = ANY($1::bigint[])`
        : `SELECT model_id, fuel_l_100km, reliability_score, parts_index, resale_index, safety_score
             FROM vehicle_model_metrics`,
      modelIds?.length ? [modelIds] : [],
    );
    (res.rows as Array<Record<string, unknown>>).forEach((row) => {
      const modelId = n(row.model_id);
      map.set(modelId, {
        modelId,
        fuelL100Km: nOrNull(row.fuel_l_100km),
        reliabilityScore: nOrNull(row.reliability_score),
        partsIndex: nOrNull(row.parts_index),
        resaleIndex: nOrNull(row.resale_index),
        safetyScore: nOrNull(row.safety_score),
      });
    });
  } catch {
    // Metrics are optional; the decision engine must still work without them.
  }
  return map;
}

function categoryMaps(categories: Category[]) {
  const byId = new Map<number, Category>();
  const bySlug = new Map<string, Category>();
  categories.forEach((category) => {
    byId.set(category.id, category);
    bySlug.set(category.slug, category);
  });
  const roots = categories.filter((category) => category.parentId == null);
  const rootOf = (id: number): Category | null => {
    const category = byId.get(id);
    if (!category) return null;
    if (category.parentId == null) return category;
    return byId.get(category.parentId) ?? category;
  };
  const descendantIds = (slug: string): Set<number> => {
    const root = bySlug.get(slug);
    if (!root) return new Set();
    const ids = new Set<number>([root.id]);
    let changed = true;
    while (changed) {
      changed = false;
      categories.forEach((category) => {
        if (category.parentId != null && ids.has(category.parentId) && !ids.has(category.id)) {
          ids.add(category.id);
          changed = true;
        }
      });
    }
    return ids;
  };
  return { byId, bySlug, roots, rootOf, descendantIds };
}

function mapListing(row: Record<string, unknown>, maps: ReturnType<typeof categoryMaps>): DecisionListing {
  const categoryId = n(row.category_id);
  const parentId = row.parent_id == null ? null : n(row.parent_id);
  const root = maps.rootOf(categoryId);
  return {
    id: n(row.id),
    slug: String(row.slug),
    title: String(row.title),
    description: row.description == null ? '' : String(row.description),
    priceToman: moneyFromIrr(row.price),
    priceType: String(row.price_type || 'fixed'),
    year: nOrNull(row.year),
    mileage: nOrNull(row.mileage),
    categoryId,
    categorySlug: String(row.category_slug),
    categoryName: String(row.category_name),
    parentId,
    rootCategoryId: root?.id ?? categoryId,
    rootCategorySlug: root?.slug ?? String(row.category_slug),
    rootCategoryName: root?.name ?? String(row.category_name),
    provinceId: nOrNull(row.province_id),
    provinceSlug: row.province_slug == null ? null : String(row.province_slug),
    provinceName: row.province_name == null ? null : String(row.province_name),
    cityName: row.city_name == null ? null : String(row.city_name),
    modelId: n(row.model_id),
    modelName: row.model_name == null ? null : String(row.model_name),
    brandName: row.brand_name == null ? null : String(row.brand_name),
    fuelType: row.fuel_type == null ? null : String(row.fuel_type),
    gearbox: row.gearbox == null ? null : String(row.gearbox),
    bodyCondition: row.body_condition == null ? null : String(row.body_condition),
    color: row.color == null ? null : String(row.color),
    primaryImage: row.primary_image == null ? null : String(row.primary_image),
    views: n(row.views),
    isFeatured: Boolean(row.is_featured),
    publishedAt: row.published_at ? new Date(String(row.published_at)).toISOString() : null,
    createdAt: row.created_at ? new Date(String(row.created_at)).toISOString() : null,
    sold: row.status === 'sold' || row.sold_at != null,
    soldAt: row.sold_at ? new Date(String(row.sold_at)).toISOString() : null,
    soldPriceToman: row.sold_price == null ? null : moneyFromIrr(row.sold_price),
  };
}

async function loadListingsByStatus(status: 'published' | 'sold'): Promise<DecisionListing[]> {
  const [db, categories] = await Promise.all([getDb(), loadCategories()]);
  const res = await db.query(LISTINGS_SQL, [status]);
  const maps = categoryMaps(categories);
  return (res.rows as Array<Record<string, unknown>>).map((row) => mapListing(row, maps));
}

export async function loadActiveListings(): Promise<DecisionListing[]> {
  return loadListingsByStatus('published');
}

export async function loadSoldListings(): Promise<DecisionListing[]> {
  return loadListingsByStatus('sold');
}

type HistoryRow = {
  categoryId: number;
  provinceId: number | null;
  priceToman: number;
  at: Date;
  demo: boolean;
};

async function loadHistory(months: number): Promise<HistoryRow[]> {
  const db = await getDb();
  // Active inventory contributes its real asking-price path (including price
  // edits); sold inventory contributes the closing price at the sale date.
  const res = await db.query(
    `WITH cutoff AS (
       SELECT NOW() - ($1::text || ' months')::interval AS at
     )
     SELECT e.price_event_id, e.category_id, e.province_id, e.slug,
            e.price_toman, e.at, e.sold
       FROM (
         SELECT e.id AS price_event_id, l.category_id, l.province_id, l.slug,
                (e.price / 10)::bigint AS price_toman, e.recorded_at AS at, false AS sold
           FROM listing_price_events e
           JOIN listings l ON l.id = e.listing_id
          WHERE l.status = 'published'
            AND l.deleted_at IS NULL
            AND e.price > 0
            AND e.recorded_at >= (SELECT at FROM cutoff)
         UNION ALL
         SELECT l.id AS price_event_id, l.category_id, l.province_id, l.slug,
                (COALESCE(l.sold_price, l.price) / 10)::bigint AS price_toman,
                COALESCE(l.sold_at, l.published_at, l.created_at) AS at,
                true AS sold
           FROM listings l
          WHERE l.status = 'sold'
            AND l.deleted_at IS NULL
            AND l.price > 0
            AND COALESCE(l.sold_at, l.published_at, l.created_at) >= (SELECT at FROM cutoff)
       ) e
      ORDER BY e.at ASC
      LIMIT 20000`,
    [String(months)],
  );
  return (res.rows as Array<Record<string, unknown>>).map((row) => ({
    categoryId: n(row.category_id),
    provinceId: nOrNull(row.province_id),
    priceToman: n(row.price_toman),
    at: new Date(String(row.at)),
    demo: String(row.slug).startsWith('market-demo-'),
  }));
}

function monthKey(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

function monthLabel(date: Date): string {
  try {
    return new Intl.DateTimeFormat('fa-IR', {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(date);
  } catch {
    return monthKey(date);
  }
}

function lastMonths(range: number): Array<{ key: string; label: string; date: Date }> {
  const now = new Date();
  const out: Array<{ key: string; label: string; date: Date }> = [];
  for (let i = range - 1; i >= 0; i--) {
    const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    out.push({ key: monthKey(date), label: monthLabel(date), date });
  }
  return out;
}

function avg(values: number[]): number | null {
  if (!values.length) return null;
  return roundToman(values.reduce((sum, value) => sum + value, 0) / values.length);
}

function groupBy<T>(items: T[], key: (item: T) => string): Map<string, T[]> {
  const map = new Map<string, T[]>();
  items.forEach((item) => {
    const k = key(item);
    const list = map.get(k) ?? [];
    list.push(item);
    map.set(k, list);
  });
  return map;
}

function pctChange(current: number | null, previous: number | null): number | null {
  if (current == null || previous == null || previous <= 0) return null;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

export async function getDecisionMeta() {
  const [categories, provinces, active, importCard, tcoAssumptions] = await Promise.all([
    loadCategories(),
    loadProvinces(),
    loadActiveListings(),
    loadImportRateCard(),
    loadTcoAssumptions(),
  ]);
  const maps = categoryMaps(categories);
  const sampleListings = active.slice(0, 8);
  const defaultListing =
    sampleListings.find((listing) => listing.rootCategorySlug === 'vehicles') ?? sampleListings[0] ?? null;

  const modelGroups = new Map<string, DecisionListing[]>();
  active.forEach((listing) => {
    const key = `${listing.categoryId}:${listing.modelId}:${listing.year ?? 'na'}`;
    const list = modelGroups.get(key) ?? [];
    list.push(listing);
    modelGroups.set(key, list);
  });
  const models = Array.from(modelGroups.values()).map((list) => {
    const sample = list[0];
    const prices = list.map((item) => item.priceToman);
    return {
      id: `${sample.categoryId}:${sample.modelId}:${sample.year ?? 'na'}`,
      modelId: sample.modelId,
      categoryId: sample.categoryId,
      categorySlug: sample.categorySlug,
      categoryName: sample.categoryName,
      title: sample.title,
      year: sample.year,
      count: list.length,
      priceMin: Math.min(...prices),
      priceMedian: median(prices),
      priceMax: Math.max(...prices),
      sampleListing: sample,
    };
  });

  return {
    generatedAt: new Date().toISOString(),
    categories: maps.roots.map((root) => ({
      id: root.id,
      name: root.name,
      slug: root.slug,
      icon: root.icon,
      children: categories
        .filter((category) => category.parentId === root.id)
        .map((child) => ({ id: child.id, name: child.name, slug: child.slug, icon: child.icon })),
    })),
    provinces,
    sampleListings,
    defaultListing,
    models,
    rates: {
      import: {
        version: importCard.version,
        effectiveFrom: importCard.effectiveFrom,
        source: importCard.source ?? DEFAULT_IMPORT_RATE_CARD.source ?? '',
      },
      tco: {
        version: tcoAssumptions.version,
        effectiveFrom: tcoAssumptions.effectiveFrom,
      },
    },
    coverage: {
      activeListings: active.length,
      insufficient: active.length < 5,
    },
  };
}

type MarketParams = { category?: string; province?: string; range: number };

export async function getMarketOverview(params: MarketParams) {
  const [categories, provinces, active, history] = await Promise.all([
    loadCategories(),
    loadProvinces(),
    loadActiveListings(),
    loadHistory(params.range),
  ]);
  const maps = categoryMaps(categories);
  const categorySet = params.category ? maps.descendantIds(params.category) : null;
  if (params.category && categorySet && categorySet.size === 0) {
    throw AppError.badRequest('دسته‌بندی یافت نشد');
  }
  const province = params.province ? provinces.find((item) => item.slug === params.province) : null;
  if (params.province && !province) throw AppError.badRequest('استان یافت نشد');

  const inScope = (item: { categoryId: number; provinceId: number | null }) =>
    (!categorySet || categorySet.has(item.categoryId)) &&
    (!province || item.provinceId === province.id);

  const scopedActive = active.filter(inScope);
  const scopedHistory = history.filter(inScope);
  const provinceOnly = (item: { provinceId: number | null }) => !province || item.provinceId === province.id;
  const categoryActive = active.filter(provinceOnly);
  const categoryHistory = history.filter(provinceOnly);
  const months = lastMonths(params.range);
  const historyByMonth = groupBy(scopedHistory, (item) => monthKey(item.at));
  const categoryHistoryByMonth = groupBy(categoryHistory, (item) => monthKey(item.at));

  const series = months.map((month) => {
    const rows = historyByMonth.get(month.key) ?? [];
    const prices = rows.map((row) => row.priceToman);
    return {
      month: month.key,
      label: month.label,
      count: rows.length,
      avgPrice: avg(prices),
      medianPrice: median(prices),
    };
  });

  const prices = scopedActive.map((listing) => listing.priceToman);
  const avgPrice = avg(prices);
  const medianPrice = median(prices);
  const lastWithData = [...series].reverse().find((point) => point.count > 0) ?? null;
  const previousWithData = [...series].reverse().slice(1).find((point) => point.count > 0) ?? null;
  const change = pctChange(lastWithData?.avgPrice ?? null, previousWithData?.avgPrice ?? null);

  const roots = maps.roots.map((root) => {
    const rootActive = categoryActive.filter((listing) => listing.rootCategoryId === root.id);
    const rootPrices = rootActive.map((listing) => listing.priceToman);
    const monthAverages = months.map((month) => {
      const rows = (categoryHistoryByMonth.get(month.key) ?? []).filter(
        (row) => maps.rootOf(row.categoryId)?.id === root.id,
      );
      return { count: rows.length, avg: avg(rows.map((row) => row.priceToman)) };
    });
    const current = [...monthAverages].reverse().find((item) => item.count > 0) ?? null;
    const previous = [...monthAverages].reverse().slice(1).find((item) => item.count > 0) ?? null;
    return {
      id: root.id,
      slug: root.slug,
      name: root.name,
      count: rootActive.length,
      avgPrice: avg(rootPrices),
      medianPrice: median(rootPrices),
      changePct: pctChange(current?.avg ?? null, previous?.avg ?? null),
    };
  });

  const heatmapMonths = months.slice(-6);
  const heatmap = maps.roots.map((root) => {
    const values = heatmapMonths.map((point, index) => {
      const rows = (categoryHistoryByMonth.get(point.key) ?? []).filter(
        (row) => maps.rootOf(row.categoryId)?.id === root.id,
      );
      const currentAvg = avg(rows.map((row) => row.priceToman));
      if (index === 0) return null;
      const prevPoint = heatmapMonths[index - 1];
      const prevRows = (categoryHistoryByMonth.get(prevPoint.key) ?? []).filter(
        (row) => maps.rootOf(row.categoryId)?.id === root.id,
      );
      return pctChange(currentAvg, avg(prevRows.map((row) => row.priceToman)));
    });
    return { id: root.id, slug: root.slug, name: root.name, values };
  });

  const p95 = quantile(prices, 0.95);
  const upper = Math.max(p95 ?? 0, Math.max(...prices, 1));
  const buckets = 8;
  const bucketCounts = Array.from({ length: buckets }, () => 0);
  prices.forEach((price) => {
    const index = Math.min(buckets - 1, Math.max(0, Math.floor((price / upper) * buckets)));
    bucketCounts[index] += 1;
  });
  const distribution = bucketCounts.map((count, index) => ({
    from: roundToman((upper * index) / buckets),
    to: roundToman((upper * (index + 1)) / buckets),
    count,
    share: prices.length ? Math.round((count / prices.length) * 1000) / 10 : 0,
  }));

  const provinceGroups = groupBy(scopedActive, (listing) => listing.provinceSlug ?? 'unknown');
  const provinceRows = Array.from(provinceGroups.entries())
    .map(([slug, list]) => ({
      slug,
      name: list[0]?.provinceName ?? 'نامشخص',
      count: list.length,
      share: scopedActive.length ? Math.round((list.length / scopedActive.length) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);

  const opportunities = roots
    .filter((root) => root.medianPrice && root.medianPrice > 0)
    .flatMap((root) => {
      const threshold = (root.medianPrice ?? 0) * 0.9;
      return scopedActive
        .filter(
          (listing) => listing.rootCategoryId === root.id && listing.priceToman < threshold,
        )
        .map((listing) => ({
          ...listing,
          discountPct:
            Math.round(((1 - listing.priceToman / (root.medianPrice ?? 1)) * 100) * 10) / 10,
        }));
    })
    .sort((a, b) => b.discountPct - a.discountPct)
    .slice(0, 6);

  const monthsWithData = series.filter((point) => point.count > 0).length;
  const demoHistory = scopedHistory.filter((row) => row.demo).length;
  const warnings: string[] = [];
  if (scopedActive.length < 5) warnings.push('تعداد آگهی‌های فعال برای تحلیل مطمئن کم است.');
  if (monthsWithData < 3) warnings.push('برای نمودار روند، داده‌ی چند ماه لازم است.');
  if (demoHistory > 0) warnings.push('بخشی از تاریخچه‌ی نمودار برای دمو با داده‌ی نمونه پر شده است.');
  return {
    generatedAt: new Date().toISOString(),
    cacheFor: 300,
    scope: {
      category: params.category ?? null,
      province: params.province ?? null,
      range: params.range,
    },
    coverage: {
      activeListings: scopedActive.length,
      historyListings: scopedHistory.length,
      demoHistory,
      monthsWithData,
      sufficient: monthsWithData >= Math.min(3, params.range) && scopedActive.length > 0,
    },
    warnings,
    kpis: {
      avgPrice,
      medianPrice,
      minPrice: prices.length ? Math.min(...prices) : null,
      maxPrice: prices.length ? Math.max(...prices) : null,
      activeListings: scopedActive.length,
      new7d: scopedActive.filter((listing) => {
        if (!listing.publishedAt) return false;
        return Date.now() - new Date(listing.publishedAt).getTime() <= 7 * 86400000;
      }).length,
      changePct: change,
      totalViews: scopedActive.reduce((sum, listing) => sum + listing.views, 0),
    },
    series,
    categories: roots,
    heatmap,
    distribution,
    provinces: provinceRows,
    opportunities,
    sampleListings: scopedActive.slice(0, 8),
  };
}

export type ValuationInput = {
  categorySlug?: string;
  modelId: number;
  year?: number;
  mileage?: number;
  condition?: 'excellent' | 'good' | 'fair' | 'needs_work';
  painted?: boolean;
  serviceHistory?: boolean;
  provinceSlug?: string;
  askingPriceToman?: number;
};

export async function estimateValuation(input: ValuationInput) {
  const [active, sold] = await Promise.all([
    loadActiveListings(),
    loadSoldListings().then((rows) => rows.filter((row) => !row.slug.startsWith('market-demo-'))),
  ]);
  const pool = [...active, ...sold];
  const categorySet = input.categorySlug
    ? categoryMaps(await loadCategories()).descendantIds(input.categorySlug)
    : null;
  let comparables = pool.filter(
    (listing) =>
      listing.modelId === input.modelId &&
      (!categorySet || categorySet.has(listing.categoryId)) &&
      (input.year == null || listing.year == null || Math.abs(listing.year - input.year) <= 1),
  );
  if (comparables.length === 0) {
    comparables = pool.filter(
      (listing) =>
        listing.modelId === input.modelId &&
        (!categorySet || categorySet.has(listing.categoryId)),
    );
  }
  const prices = comparables.map((listing) =>
    listing.sold ? listing.soldPriceToman ?? listing.priceToman : listing.priceToman,
  );
  if (!prices.length) {
    return {
      method: 'insufficient' as const,
      confidence: 'low' as const,
      sampleSize: 0,
      soldSampleSize: 0,
      fairValue: null,
      p25: null,
      p75: null,
      askingPrice: input.askingPriceToman ?? null,
      gapPct: null,
      adjustments: [],
      comparables: [],
      message: 'برای این مدل هنوز آگهی فعال کافی برای ارزش‌گذاری وجود ندارد.',
    };
  }
  const base = median(prices) ?? prices[0];
  const years = comparables.map((listing) => listing.year).filter((year): year is number => year != null);
  const mileages = comparables
    .map((listing) => listing.mileage)
    .filter((mileage): mileage is number => mileage != null);
  const medianYear = years.length ? median(years) : null;
  const medianMileage = mileages.length ? median(mileages) : null;
  const adjustments: Array<{ factor: string; delta: number; reason: string }> = [];

  if (input.year != null && medianYear != null) {
    const delta = Math.round(base * clamp((input.year - medianYear) * 0.03, -0.1, 0.1));
    if (delta !== 0) adjustments.push({ factor: 'year', delta, reason: 'اختلاف سال مدل با نمونه‌ها' });
  }
  if (input.mileage != null && medianMileage != null) {
    const delta = Math.round(base * clamp(((medianMileage - input.mileage) / 10000) * 0.004, -0.15, 0.15));
    if (delta !== 0) adjustments.push({ factor: 'mileage', delta, reason: 'اختلاف کارکرد با نمونه‌ها' });
  }
  if (input.condition) {
    const factor = { excellent: 0.04, good: 0, fair: -0.06, needs_work: -0.15 }[input.condition] ?? 0;
    if (factor !== 0) {
      adjustments.push({ factor: 'condition', delta: Math.round(base * factor), reason: 'وضعیت بدنه و موتور' });
    }
  }
  if (input.painted) {
    adjustments.push({ factor: 'paint', delta: Math.round(base * -0.04), reason: 'سابقه رنگ‌شدگی' });
  }
  if (input.serviceHistory) {
    adjustments.push({ factor: 'service', delta: Math.round(base * 0.03), reason: 'سرویس دوره‌ای کامل' });
  }
  const fairValue = roundToman(base + adjustments.reduce((sum, item) => sum + item.delta, 0));
  const p25 = comparables.length >= 3 ? quantile(prices, 0.25) ?? Math.round(fairValue * 0.92) : Math.round(fairValue * 0.92);
  const p75 = comparables.length >= 3 ? quantile(prices, 0.75) ?? Math.round(fairValue * 1.08) : Math.round(fairValue * 1.08);
  const confidence = comparables.length >= 8 ? 'high' : comparables.length >= 4 ? 'medium' : 'low';
  const soldSampleSize = comparables.filter((listing) => listing.sold).length;
  const ordered = [...comparables].sort((a, b) => Number(Boolean(a.sold)) - Number(Boolean(b.sold)));
  return {
    method: 'comparables' as const,
    confidence,
    sampleSize: comparables.length,
    soldSampleSize,
    fairValue,
    p25,
    p75,
    askingPrice: input.askingPriceToman ?? null,
    gapPct:
      input.askingPriceToman != null && fairValue > 0
        ? Math.round(((input.askingPriceToman - fairValue) / fairValue) * 1000) / 10
        : null,
    adjustments,
    comparables: ordered.slice(0, 10),
    message:
      comparables.length < 4
        ? 'نمونه‌ی قابل مقایسه محدود است؛ بازه را با احتیاط بخوان.'
        : soldSampleSize > 0
          ? `این برآورد شامل ${soldSampleSize} آگهی فروخته‌شده/آرشیوی نیز هست.`
          : null,
  };
}

export type MatchInput = {
  budgetToman?: number;
  bodyTypes?: string[];
  fuels?: string[];
  transmission?: string;
  priorities?: string[];
  provinceSlug?: string;
};

type CandidateGroup = {
  key: string;
  categoryId: number;
  categorySlug: string;
  rootCategorySlug: string;
  modelId: number;
  title: string;
  year: number | null;
  count: number;
  prices: number[];
  sample: DecisionListing;
};

function groupCandidates(active: DecisionListing[]): CandidateGroup[] {
  const groups = new Map<string, DecisionListing[]>();
  active.forEach((listing) => {
    const key = `${listing.categoryId}:${listing.modelId}:${listing.year ?? 'na'}`;
    const list = groups.get(key) ?? [];
    list.push(listing);
    groups.set(key, list);
  });
  return Array.from(groups.entries()).map(([key, list]) => {
    const sample = list[0];
    return {
      key,
      categoryId: sample.categoryId,
      categorySlug: sample.categorySlug,
      rootCategorySlug: sample.rootCategorySlug,
      modelId: sample.modelId,
      title: sample.title,
      year: sample.year,
      count: list.length,
      prices: list.map((item) => item.priceToman),
      sample,
    };
  });
}

export async function getMatches(input: MatchInput) {
  const [active, metricsByModel] = await Promise.all([loadActiveListings(), loadModelMetrics()]);
  const categoryMedians = new Map<number, number>();
  groupBy(active, (listing) => String(listing.rootCategoryId)).forEach((list, rootId) => {
    categoryMedians.set(Number(rootId), median(list.map((item) => item.priceToman)) ?? 0);
  });
  const listed = groupCandidates(active);
  const budget = input.budgetToman && input.budgetToman > 0 ? input.budgetToman : null;
  const bodies = new Set((input.bodyTypes ?? []).filter(Boolean));
  const fuels = new Set((input.fuels ?? []).filter(Boolean));
  const transmission = input.transmission;
  const filtered = listed.filter((candidate) => {
    const sample = candidate.sample;
    if (bodies.size && !bodies.has(sample.categorySlug) && !bodies.has(sample.rootCategorySlug)) return false;
    if (fuels.size && sample.fuelType && !fuels.has(sample.fuelType)) return false;
    if (transmission && sample.gearbox && transmission !== sample.gearbox) return false;
    if (budget && (median(candidate.prices) ?? 0) > budget * 1.1) return false;
    return true;
  });
  const working = filtered.length ? filtered : listed;
  const candidates = working
    .map((candidate) => {
      const price = median(candidate.prices) ?? candidate.sample.priceToman;
      const categoryMedian = categoryMedians.get(candidate.sample.rootCategoryId) ?? price;
      const budgetFit = budget ? (price <= budget ? 100 : clamp((budget / price) * 100, 0, 100)) : 70;
      const value = categoryMedian > 0 ? clamp(100 - (price / categoryMedian - 1) * 100, 0, 100) : 70;
      const yearScore = candidate.year != null ? clamp(((candidate.year - 1390) / 16) * 100, 0, 100) : 50;
      const mileageScore = candidate.sample.mileage != null ? clamp(100 - (candidate.sample.mileage / 200000) * 100, 0, 100) : 50;
      const metrics = metricsByModel.get(candidate.sample.modelId) ?? null;
      const physicalCondition = (yearScore + mileageScore) / 2;
      const condition =
        metrics?.reliabilityScore != null
          ? physicalCondition * 0.7 + metrics.reliabilityScore * 0.3
          : physicalCondition;
      const provinceMatch = input.provinceSlug && candidate.sample.provinceSlug === input.provinceSlug;
      const supply = clamp(candidate.count * 12 + (provinceMatch ? 25 : 0), 0, 100);
      let priority = 60;
      if (input.priorities?.includes('economy') && budget && price < budget * 0.75) priority += 15;
      if (input.priorities?.includes('economy') && metrics?.partsIndex != null) {
        priority += (metrics.partsIndex - 50) * 0.15;
      }
      if (input.priorities?.includes('space') && /suv|crossover|pickup/i.test(candidate.sample.categorySlug)) priority += 12;
      if (input.priorities?.includes('safety')) {
        priority += metrics?.safetyScore != null
          ? (metrics.safetyScore - 50) * 0.25
          : candidate.year != null && candidate.year >= 1400
            ? 8
            : 0;
      }
      priority = clamp(priority, 0, 100);
      const total = Math.round(
        budgetFit * 0.3 + value * 0.3 + condition * 0.2 + supply * 0.1 + priority * 0.1,
      );
      const reasons: string[] = [];
      const tradeoffs: string[] = [];
      if (budget && price <= budget) reasons.push('در محدوده‌ی بودجه');
      if (value >= 60) reasons.push('قیمت نسبت به میانه‌ی دسته مناسب است');
      if (condition >= 65) reasons.push('سال و کارکرد مناسب');
      if (metrics?.reliabilityScore != null && metrics.reliabilityScore >= 75) reasons.push('اطمینان فنی بالاتر از میانگین');
      if (provinceMatch) reasons.push('نمونه‌ی فعال در استان شما');
      if (budget && price > budget) tradeoffs.push('کمی بالاتر از بودجه');
      if (candidate.count < 3) tradeoffs.push('نمونه‌ی محدود برای مقایسه');
      if (candidate.sample.mileage != null && candidate.sample.mileage > 120000) tradeoffs.push('کارکرد بالا');
      if (metrics?.partsIndex != null && metrics.partsIndex < 40) tradeoffs.push('شاخص قطعات و تعمیر پایین');
      return {
        ...candidate,
        price,
        score: total,
        matchScore: total,
        scoreBreakdown: {
          budget: Math.round(budgetFit),
          value: Math.round(value),
          condition: Math.round(condition),
          supply: Math.round(supply),
          priorities: Math.round(priority),
        },
        reasons,
        tradeoffs,
        metrics,
        confidence: candidate.count >= 5 ? 'high' : candidate.count >= 2 ? 'medium' : 'low',
        sampleListing: candidate.sample,
        listingCount: candidate.count,
        priceRange: {
          min: Math.min(...candidate.prices),
          median: price,
          max: Math.max(...candidate.prices),
        },
      };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 8);
  return {
    generatedAt: new Date().toISOString(),
    candidates,
    warning:
      !filtered.length && candidates.length
        ? 'با فیلترهای فعلی گزینه‌ای پیدا نشد؛ نزدیک‌ترین گزینه‌ها نمایش داده شده‌اند.'
        : null,
    coverage: { activeListings: active.length, candidates: candidates.length },
  };
}

export type ImportInput = {
  basePriceUsd: number;
  exchangeRateToman: number;
  engineCc: number;
  fuel: string;
  isNew: boolean;
  importType: string;
  originCountry?: string;
  modelYear?: number;
};

export function getImportQuote(
  input: ImportInput,
  card: ImportRateCard = DEFAULT_IMPORT_RATE_CARD,
) {
  const basePriceUsd = Math.max(0, Number(input.basePriceUsd) || 0);
  const exchangeRateToman = Math.max(1, Number(input.exchangeRateToman) || 1);
  const engineCc = Math.max(0, Number(input.engineCc) || 0);
  const fuel = input.fuel || 'بنزین';
  const rate = dutyRate(engineCc, fuel, input.isNew, card);
  const multiplier = importMultiplier(input.importType, card);
  const cifRaw = roundToman(basePriceUsd * exchangeRateToman);
  const dutyRaw = roundToman(cifRaw * rate);
  const vatRaw = roundToman((cifRaw + dutyRaw) * card.vatRate);
  const clearanceRaw = card.clearanceToman;
  const transportRaw = card.transportToman;
  const profitRaw = roundToman(cifRaw * card.commercialProfitRate);
  const total = roundToman(
    (cifRaw + dutyRaw + vatRaw + clearanceRaw + transportRaw + profitRaw) * multiplier,
  );
  const lines = [
    { key: 'cif', label: 'CIF (ارز + حمل)', amount: roundToman(cifRaw * multiplier), rate: null as number | null },
    { key: 'duty', label: 'تعرفه گمرکی', amount: roundToman(dutyRaw * multiplier), rate },
    { key: 'vat', label: 'مالیات ارزش افزوده', amount: roundToman(vatRaw * multiplier), rate: card.vatRate },
    { key: 'clearance', label: 'ترخیص و خدمات', amount: roundToman(clearanceRaw * multiplier), rate: null },
    { key: 'transport', label: 'حمل و بیمه', amount: roundToman(transportRaw * multiplier), rate: null },
    { key: 'profit', label: 'سود بازرگانی', amount: roundToman(profitRaw * multiplier), rate: card.commercialProfitRate },
  ];
  const effectiveRate = cifRaw > 0 ? Math.round(((dutyRaw + vatRaw) / cifRaw) * 1000) / 1000 : 0;

  const calculateAt = (exchangeRate: number, dutyModifier = 0) => {
    const localCif = roundToman(basePriceUsd * exchangeRate);
    const localRate = Math.max(0.04, rate + dutyModifier);
    const localDuty = roundToman(localCif * localRate);
    const localVat = roundToman((localCif + localDuty) * card.vatRate);
    return roundToman(
      (localCif + localDuty + localVat + clearanceRaw + transportRaw + localCif * card.commercialProfitRate) *
        multiplier,
    );
  };

  return {
    generatedAt: new Date().toISOString(),
    rateCard: {
      version: card.version,
      effectiveFrom: card.effectiveFrom,
      source: card.source ?? '',
    },
    input: {
      basePriceUsd,
      exchangeRateToman,
      engineCc,
      fuel,
      isNew: input.isNew,
      importType: input.importType,
      originCountry: input.originCountry ?? null,
      modelYear: input.modelYear ?? null,
    },
    lines,
    cif: cifRaw,
    dutyRate: rate,
    vatRate: card.vatRate,
    multiplier,
    total,
    effectiveRate,
    sensitivity: {
      exchangeRate: [56000, 60000, 64000, 68000, 72000, 76000, 80000].map((exchangeRate) => ({
        exchangeRate,
        total: calculateAt(exchangeRate),
      })),
      duty: [-0.05, 0, 0.05].map((delta) => ({
        deltaPp: Math.round(delta * 100),
        total: calculateAt(exchangeRateToman, delta),
      })),
    },
    disclaimer: 'این محاسبه برآوردی است؛ نرخ‌نامه رسمی، ارزش ارزی و شرایط روز ملاک است.',
  };
}

export type TcoInput = {
  priceToman: number;
  modelId?: number;
  annualKm?: number;
  fuelPer100Km?: number;
  fuelPriceToman?: number;
  insuranceRate?: number;
  maintenanceRate?: number;
  taxRate?: number;
  years?: number;
};

type TcoInternalInput = TcoInput & { residualShift?: number };

type TcoComputation = {
  price: number;
  annualKm: number;
  fuelPer100Km: number;
  fuelPrice: number;
  insuranceRate: number;
  maintenanceRate: number;
  taxRate: number;
  years: number;
  rows: Array<{
    year: number;
    depreciation: number;
    fuel: number;
    insurance: number;
    maintenance: number;
    taxes: number;
    total: number;
    residualValue: number;
    cumulative: number;
  }>;
  totalCost: number;
  residualPct: number;
};

function computeTco(input: TcoInternalInput, assumptions: TcoAssumptions = DEFAULT_TCO_ASSUMPTIONS): TcoComputation {
  const price = Math.max(0, Number(input.priceToman) || 0);
  const annualKm = Math.max(1000, input.annualKm ?? assumptions.annualKm);
  const fuelPer100Km = Math.max(0, input.fuelPer100Km ?? assumptions.fuelPer100Km);
  const fuelPrice = Math.max(0, input.fuelPriceToman ?? assumptions.fuelPriceToman);
  const insuranceRate = Math.max(0, input.insuranceRate ?? assumptions.insuranceRate);
  const maintenanceRate = Math.max(0, input.maintenanceRate ?? assumptions.maintenanceRate);
  const taxRate = Math.max(0, input.taxRate ?? assumptions.taxRate);
  const years = Math.min(10, Math.max(1, input.years ?? assumptions.years));
  const residualShift = input.residualShift ?? 0;
  let previousResidual = 1;
  let cumulative = 0;
  const rows = Array.from({ length: years }, (_, index) => {
    const baseResidual =
      assumptions.residualCurve[Math.min(index, assumptions.residualCurve.length - 1)];
    const residual = clamp(baseResidual + residualShift, 0.1, 1);
    const depreciation = roundToman(price * (previousResidual - residual));
    previousResidual = residual;
    const fuel = roundToman((annualKm * fuelPer100Km * fuelPrice) / 100);
    const insurance = roundToman(price * insuranceRate);
    const maintenance = roundToman(price * maintenanceRate);
    const taxes = roundToman(price * taxRate);
    const total = depreciation + fuel + insurance + maintenance + taxes;
    cumulative += total;
    return {
      year: index + 1,
      depreciation,
      fuel,
      insurance,
      maintenance,
      taxes,
      total,
      residualValue: roundToman(price * residual),
      cumulative,
    };
  });
  return {
    price,
    annualKm,
    fuelPer100Km,
    fuelPrice,
    insuranceRate,
    maintenanceRate,
    taxRate,
    years,
    rows,
    totalCost: rows.reduce((sum, row) => sum + row.total, 0),
    residualPct: Math.round((previousResidual ?? 0) * 1000) / 10,
  };
}

export async function getCurrentImportQuote(input: ImportInput) {
  const card = await loadImportRateCard();
  return getImportQuote(input, card);
}

export function getTco(input: TcoInput, assumptions: TcoAssumptions = DEFAULT_TCO_ASSUMPTIONS) {
  const base = computeTco(input, assumptions);
  const scenario = (overrides: Partial<TcoInternalInput>) =>
    computeTco({ ...input, ...overrides }, assumptions).totalCost;
  const sensitivity = [
    { key: 'annualKm', label: 'کارکرد سالانه', low: scenario({ annualKm: base.annualKm * 0.8 }), high: scenario({ annualKm: base.annualKm * 1.2 }) },
    { key: 'fuel', label: 'قیمت سوخت', low: scenario({ fuelPriceToman: base.fuelPrice * 0.8 }), high: scenario({ fuelPriceToman: base.fuelPrice * 1.2 }) },
    { key: 'resale', label: 'ارزش فروش', low: scenario({ residualShift: -0.1 }), high: scenario({ residualShift: 0.1 }) },
    { key: 'insurance', label: 'بیمه', low: scenario({ insuranceRate: base.insuranceRate * 0.8 }), high: scenario({ insuranceRate: base.insuranceRate * 1.2 }) },
  ];

  return {
    generatedAt: new Date().toISOString(),
    assumptions: {
      version: assumptions.version,
      effectiveFrom: assumptions.effectiveFrom,
      annualKm: base.annualKm,
      fuelPer100Km: base.fuelPer100Km,
      fuelPriceToman: base.fuelPrice,
      insuranceRate: base.insuranceRate,
      maintenanceRate: base.maintenanceRate,
      taxRate: base.taxRate,
      years: base.years,
    },
    years: base.rows,
    totalCost: base.totalCost,
    monthly: Math.round(base.totalCost / (base.years * 12)),
    perKm: base.annualKm * base.years > 0 ? Math.round(base.totalCost / (base.annualKm * base.years)) : null,
    residualPct: base.residualPct,
    sensitivity,
  };
}

export async function getCurrentTco(input: TcoInput) {
  const [assumptions, metrics] = await Promise.all([
    loadTcoAssumptions(),
    input.modelId ? loadModelMetrics([input.modelId]) : Promise.resolve(new Map()),
  ]);
  const modelFuel = input.modelId ? metrics.get(input.modelId)?.fuelL100Km ?? undefined : undefined;
  return getTco(
    { ...input, fuelPer100Km: input.fuelPer100Km ?? modelFuel },
    assumptions,
  );
}

