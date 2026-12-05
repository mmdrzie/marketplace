export type DecisionMode = 'buy' | 'sell' | 'import' | 'analyze';
export type DecisionCondition = 'excellent' | 'good' | 'fair' | 'needs_work';
export type Confidence = 'low' | 'medium' | 'high';

export interface DecisionListing {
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
}

export interface DecisionCategory {
  id: number;
  name: string;
  slug: string;
  icon: string | null;
  children: Array<{ id: number; name: string; slug: string; icon: string | null }>;
}

export interface DecisionProvince {
  id: number;
  name: string;
  slug: string;
}

export interface DecisionModelGroup {
  id: string;
  modelId: number;
  categoryId: number;
  categorySlug: string;
  categoryName: string;
  title: string;
  year: number | null;
  count: number;
  priceMin: number;
  priceMedian: number | null;
  priceMax: number;
  sampleListing: DecisionListing;
}

export interface DecisionMeta {
  generatedAt: string;
  categories: DecisionCategory[];
  provinces: DecisionProvince[];
  sampleListings: DecisionListing[];
  defaultListing: DecisionListing | null;
  models: DecisionModelGroup[];
  rates: {
    import: { version: string; effectiveFrom: string; source: string };
    tco: { version: string; effectiveFrom: string };
  };
  coverage: { activeListings: number; insufficient: boolean };
}

export interface MarketPoint {
  month: string;
  label: string;
  count: number;
  avgPrice: number | null;
  medianPrice: number | null;
}

export interface MarketCategoryRow {
  id: number;
  slug: string;
  name: string;
  count: number;
  avgPrice: number | null;
  medianPrice: number | null;
  changePct: number | null;
}

export interface MarketHeatmapRow {
  id: number;
  slug: string;
  name: string;
  values: Array<number | null>;
}

export interface MarketDistributionRow {
  from: number;
  to: number;
  count: number;
  share: number;
}

export interface MarketProvinceRow {
  slug: string;
  name: string;
  count: number;
  share: number;
}

export interface MarketOpportunity extends DecisionListing {
  discountPct: number;
}

export interface MarketOverview {
  generatedAt: string;
  cacheFor: number;
  scope: { category: string | null; province: string | null; range: number };
  coverage: {
    activeListings: number;
    historyListings: number;
    demoHistory?: number;
    monthsWithData: number;
    sufficient: boolean;
  };
  warnings: string[];
  kpis: {
    avgPrice: number | null;
    medianPrice: number | null;
    minPrice: number | null;
    maxPrice: number | null;
    activeListings: number;
    new7d: number;
    changePct: number | null;
    totalViews: number;
  };
  series: MarketPoint[];
  categories: MarketCategoryRow[];
  heatmap: MarketHeatmapRow[];
  distribution: MarketDistributionRow[];
  provinces: MarketProvinceRow[];
  opportunities: MarketOpportunity[];
  sampleListings: DecisionListing[];
}

export interface ValuationInput {
  categorySlug?: string;
  modelId: number;
  year?: number;
  mileage?: number;
  condition?: DecisionCondition;
  painted?: boolean;
  serviceHistory?: boolean;
  provinceSlug?: string;
  askingPriceToman?: number;
}

export interface ValuationAdjustment {
  factor: string;
  delta: number;
  reason: string;
}

export interface ValuationResult {
  method: 'comparables' | 'insufficient';
  confidence: Confidence;
  sampleSize: number;
  soldSampleSize?: number;
  fairValue: number | null;
  p25: number | null;
  p75: number | null;
  askingPrice: number | null;
  gapPct: number | null;
  adjustments: ValuationAdjustment[];
  comparables: DecisionListing[];
  message: string | null;
}

export interface MatchScoreBreakdown {
  budget: number;
  value: number;
  condition: number;
  supply: number;
  priorities: number;
}

export interface VehicleModelMetrics {
  modelId: number;
  fuelL100Km: number | null;
  reliabilityScore: number | null;
  partsIndex: number | null;
  resaleIndex: number | null;
  safetyScore: number | null;
}

export interface MatchCandidate {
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
  sampleListing: DecisionListing;
  metrics: VehicleModelMetrics | null;
  listingCount: number;
  price: number;
  priceRange: { min: number; median: number; max: number };
  score: number;
  matchScore: number;
  scoreBreakdown: MatchScoreBreakdown;
  reasons: string[];
  tradeoffs: string[];
  confidence: Confidence;
}

export interface MatchResult {
  generatedAt: string;
  candidates: MatchCandidate[];
  warning: string | null;
  coverage: { activeListings: number; candidates: number };
}

export interface MatchInput {
  budgetToman?: number;
  bodyTypes?: string[];
  fuels?: string[];
  transmission?: string;
  priorities?: string[];
  provinceSlug?: string;
}

export interface ImportInput {
  basePriceUsd: number;
  exchangeRateToman: number;
  engineCc: number;
  fuel: string;
  isNew: boolean;
  importType: string;
  originCountry?: string;
  modelYear?: number;
}

export interface ImportLine {
  key: string;
  label: string;
  amount: number;
  rate: number | null;
}

export interface ImportQuote {
  generatedAt: string;
  rateCard: { version: string; effectiveFrom: string; source: string };
  input: ImportInput;
  lines: ImportLine[];
  cif: number;
  dutyRate: number;
  vatRate: number;
  multiplier: number;
  total: number;
  effectiveRate: number;
  sensitivity: {
    exchangeRate: Array<{ exchangeRate: number; total: number }>;
    duty: Array<{ deltaPp: number; total: number }>;
  };
  disclaimer: string;
}

export interface TcoYear {
  year: number;
  depreciation: number;
  fuel: number;
  insurance: number;
  maintenance: number;
  taxes: number;
  total: number;
  residualValue: number;
  cumulative: number;
}

export interface TcoResult {
  generatedAt: string;
  assumptions: {
    version: string;
    effectiveFrom: string;
    annualKm: number;
    fuelPer100Km: number;
    fuelPriceToman: number;
    insuranceRate: number;
    maintenanceRate: number;
    taxRate: number;
    years: number;
  };
  years: TcoYear[];
  totalCost: number;
  monthly: number;
  perKm: number | null;
  residualPct: number;
  sensitivity: Array<{ key: string; label: string; low: number; high: number }>;
}
