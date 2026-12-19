'use client';

import { useEffect, useMemo, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import {
  BarChart3,
  Car,
  Check,
  Info,
  Package,
  Printer,
  Share2,
  Ship,
  Tag,
} from 'lucide-react';
import { Breadcrumbs } from '@/components/common/Breadcrumbs';
import { RadarChart } from '@/components/compare/RadarChart';
import {
  BarList,
  ChartCard,
  DecisionMatrix,
  Donut,
  FactorChart,
  Heatmap,
  Histogram,
  ScatterPlot,
  ScoreRing,
  ScoreStack,
  SensitivityChart,
  Sparkline,
  TcoBars,
  Tornado,
  TrendChart,
  ValuationTrack,
  Waterfall,
  compactToman,
  fa,
  faYear,
  gapClass,
  listingSubtitle,
  pct,
} from '@/components/decision/Charts';
import {
  useDecisionMeta,
  useImportQuote,
  useMarketOverview,
  useMatches,
  useTco,
  useValuation,
} from '@/hooks/useDecisionData';
import type {
  DecisionListing,
  DecisionMeta,
  DecisionMode,
  ImportInput,
  MarketOverview,
  MatchCandidate,
  MatchInput,
  ValuationInput,
} from '@/types/decision';

type Props = {
  initialMeta: DecisionMeta;
  initialMarket?: MarketOverview;
};

const SECTION_IDS = ['overview', 'market', 'match', 'valuation', 'tco', 'import', 'decision'] as const;
type SectionId = (typeof SECTION_IDS)[number];

const BODY_OPTIONS = [
  { slug: 'sedan', label: 'سدان' },
  { slug: 'suv', label: 'شاسی‌بلند' },
  { slug: 'hatchback', label: 'هاچ‌بک' },
  { slug: 'pickup', label: 'وانت' },
  { slug: 'truck', label: 'کامیون' },
  { slug: 'tractor', label: 'تراکتور' },
  { slug: 'motorcycles', label: 'موتورسیکلت' },
];

const FUEL_OPTIONS = ['بنزین', 'هیبرید', 'برقی', 'دیزل'];
const GEAR_OPTIONS = ['اتوماتیک', 'دستی'];
const PRIORITY_OPTIONS = [
  { value: 'economy', label: 'اقتصاد' },
  { value: 'resale', label: 'ارزش فروش' },
  { value: 'safety', label: 'ایمنی' },
  { value: 'space', label: 'فضا' },
  { value: 'power', label: 'قدرت' },
];

const MODE_COPY: Record<DecisionMode, { title: string; sub: string; target: SectionId }> = {
  buy: { title: 'می‌خرم', sub: 'از نیاز تا بهترین گزینه', target: 'match' },
  sell: { title: 'می‌فروشم', sub: 'قیمت منصفانه و هزینه مالکیت', target: 'valuation' },
  import: { title: 'وارد می‌کنم', sub: 'هزینه تا پلاک و مقایسه با داخلی', target: 'import' },
  analyze: { title: 'فقط تحلیل بازار', sub: 'بدون انتخاب خودرو', target: 'market' },
};

function budgetLabel(toman: number): string {
  const million = toman / 1_000_000;
  if (million >= 1000) return `${fa(million / 1000, million % 1000 ? 1 : 0)} میلیارد`;
  return `${fa(million)} میلیون`;
}

function defaultNeed(listing: DecisionListing | null): MatchInput {
  const price = listing?.priceToman ?? 5_000_000_000;
  const isCar = !listing || listing.rootCategorySlug === 'vehicles';
  return {
    budgetToman: Math.max(500_000_000, Math.round((price * 1.05) / 1_000_000) * 1_000_000),
    bodyTypes: isCar ? ['sedan', 'suv', 'hatchback', 'pickup'] : listing ? [listing.categorySlug] : [],
    fuels: [],
    transmission: undefined,
    priorities: ['economy', 'resale'],
    provinceSlug: undefined,
  };
}

function profileFromListing(listing: DecisionListing | null): ValuationInput | null {
  if (!listing) return null;
  return {
    categorySlug: listing.categorySlug,
    modelId: listing.modelId,
    year: listing.year ?? undefined,
    mileage: listing.mileage ?? undefined,
    condition: 'good',
    painted: false,
    serviceHistory: true,
    provinceSlug: listing.provinceSlug ?? undefined,
    askingPriceToman: listing.priceToman,
  };
}

type ValuationForm = {
  year: string;
  mileage: string;
  condition: 'excellent' | 'good' | 'fair' | 'needs_work';
  painted: boolean;
  serviceHistory: boolean;
};

function formFromListing(listing: DecisionListing | null): ValuationForm {
  return {
    year: listing?.year ? String(listing.year) : '',
    mileage: listing?.mileage != null ? String(listing.mileage) : '',
    condition: 'good',
    painted: false,
    serviceHistory: true,
  };
}

type NeedDraft = {
  budgetMillion: number;
  body: string[];
  fuel: string[];
  gear: string;
  priority: string;
  province: string;
};

function draftFromNeed(need: MatchInput): NeedDraft {
  return {
    budgetMillion: Math.round((need.budgetToman ?? 5_000_000_000) / 1_000_000),
    body: need.bodyTypes ?? [],
    fuel: need.fuels ?? [],
    gear: need.transmission ?? '',
    priority: need.priorities?.[0] ?? 'economy',
    province: need.provinceSlug ?? '',
  };
}

function formatMonth(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  try {
    return new Intl.DateTimeFormat('fa-IR', { month: 'long', year: 'numeric', timeZone: 'Asia/Tehran' }).format(date);
  } catch {
    return '—';
  }
}

function rateVersionLabel(version: string, effectiveFrom: string): string {
  const number = Number(version.match(/v(\d+)/)?.[1] ?? 1);
  return `نسخه ${fa(number)} · ${formatMonth(effectiveFrom)}`;
}

function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  try {
    return new Intl.DateTimeFormat('fa-IR', {
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Asia/Tehran',
    }).format(date);
  } catch {
    return '—';
  }
}

function SectionHead({
  kicker,
  title,
  subtitle,
  side,
}: {
  kicker: string;
  title: React.ReactNode;
  subtitle?: string;
  side?: React.ReactNode;
}) {
  return (
    <div className="dc-section-head">
      <div>
        <span className="dc-kicker">{kicker}</span>
        <h2 className="dc-section-title">{title}</h2>
        {subtitle ? <p className="dc-section-sub">{subtitle}</p> : null}
      </div>
      {side ? <div className="dc-head-side">{side}</div> : null}
    </div>
  );
}

function Kpi({
  label,
  value,
  unit,
  foot,
  trend,
  spark,
  valueClassName,
}: {
  label: string;
  value: string;
  unit?: string;
  foot?: string;
  trend?: number | null;
  spark?: number[];
  valueClassName?: string;
}) {
  return (
    <div className="dc-kpi">
      <div className="dc-kpi-label">{label}</div>
      <div className="dc-kpi-value">
        <b className={`dc-num ${valueClassName ?? ''}`}>{value}</b>
        {unit ? <span>{unit}</span> : null}
        {trend != null ? <span className={trend >= 0 ? 'dc-up dc-num' : 'dc-down dc-num'}>{pct(trend)}</span> : null}
      </div>
      {foot ? <div className="dc-kpi-foot">{foot}</div> : null}
      {spark && spark.length > 1 ? (
        <div className="dc-spark"><Sparkline values={spark} color={trend != null && trend < 0 ? 'var(--color-destructive)' : 'var(--color-success)'} /></div>
      ) : null}
    </div>
  );
}

function Empty({ title, text, action }: { title: string; text: string; action?: React.ReactNode }) {
  return (
    <div className="dc-empty">
      <Info className="h-4 w-4" />
      <b>{title}</b>
      <span>{text}</span>
      {action}
    </div>
  );
}

function Skeleton({ height = 120 }: { height?: number }) {
  return <div className="dc-skeleton" style={{ height }} aria-hidden="true" />;
}

function CandidateCard({
  candidate,
  active,
  onSelect,
}: {
  candidate: MatchCandidate;
  active: boolean;
  onSelect: () => void;
}) {
  return (
    <button type="button" className={`dc-candidate${active ? ' active' : ''}`} onClick={onSelect} aria-pressed={active}>
      <div className="dc-candidate-top">
        <div>
          <div className="dc-candidate-name">{candidate.title.split('،')[0]}</div>
          <div className="dc-candidate-price">
            {faYear(candidate.year)} · {compactToman(candidate.priceRange.median)}
          </div>
        </div>
        <div className="dc-candidate-score">{fa(candidate.score)}٪</div>
      </div>
      <div className="dc-candidate-reason">
        {candidate.reasons[0] ?? 'نزدیک‌ترین گزینه به نیاز فعلی'}
      </div>
      <div className="dc-candidate-badges">
        {candidate.reasons.slice(1, 2).map((reason) => (
          <span className="dc-badge good" key={reason}>{reason}</span>
        ))}
        {candidate.tradeoffs[0] ? <span className="dc-badge warn">{candidate.tradeoffs[0]}</span> : null}
        <span className="dc-badge neutral">{candidate.listingCount} آگهی</span>
      </div>
    </button>
  );
}

export default function DecisionCenter({ initialMeta, initialMarket }: Props) {
  const metaQuery = useDecisionMeta(initialMeta);
  const meta = metaQuery.data ?? initialMeta;
  const initialListing = meta.defaultListing ?? meta.sampleListings[0] ?? null;
  const [mode, setMode] = useState<DecisionMode>('buy');
  const [range, setRange] = useState<number>(initialMarket?.scope.range ?? 12);
  const [marketCategory, setMarketCategory] = useState<string | undefined>(
    initialMarket?.scope.category ?? initialListing?.rootCategorySlug ?? undefined,
  );
  const [province, setProvince] = useState<string | undefined>(undefined);
  const [selected, setSelected] = useState<DecisionListing | null>(initialListing);
  const [need, setNeed] = useState<MatchInput>(() => defaultNeed(initialListing));
  const [draft, setDraft] = useState<NeedDraft>(() => draftFromNeed(defaultNeed(initialListing)));
  const [needOpen, setNeedOpen] = useState(false);
  const [profile, setProfile] = useState<ValuationInput | null>(() => profileFromListing(initialListing));
  const [valuationForm, setValuationForm] = useState<ValuationForm>(() => formFromListing(initialListing));
  const [importInput, setImportInput] = useState<ImportInput>({
    basePriceUsd: 40_000,
    exchangeRateToman: 68_000,
    engineCc: 2000,
    fuel: 'بنزین',
    isNew: true,
    importType: 'tarh_novin',
    originCountry: 'آلمان',
    modelYear: new Date().getFullYear() - 621,
  });
  const [tcoInput, setTcoInput] = useState<{ priceToman: number; modelId?: number; annualKm: number; years: number }>({
    priceToman: initialListing?.priceToman ?? 0,
    modelId: initialListing?.modelId,
    annualKm: 20_000,
    years: 5,
  });
  const [activeSection, setActiveSection] = useState<SectionId>('overview');
  const [urlReady, setUrlReady] = useState(false);
  const [copied, setCopied] = useState(false);

  const marketQuery = useMarketOverview({ category: marketCategory, province, range }, initialMarket);
  const matchQuery = useMatches(need);
  const valuationQuery = useValuation(profile);
  const tcoQuery = useTco(tcoInput.priceToman > 0 ? tcoInput : null);
  const importQuery = useImportQuote(importInput);

  const market = marketQuery.data;
  const match = matchQuery.data;
  const valuation = valuationQuery.data;
  const tco = tcoQuery.data;
  const quote = importQuery.data;

  const selectedCandidate = useMemo(() => {
    if (!match?.candidates || !selected) return null;
    return (
      match.candidates.find((candidate) => candidate.sample.id === selected.id) ??
      match.candidates.find(
        (candidate) =>
          candidate.modelId === selected.modelId &&
          candidate.categorySlug === selected.categorySlug &&
          candidate.year === selected.year,
      ) ??
      null
    );
  }, [match, selected]);

  const score = selectedCandidate?.score ?? null;
  const fairValue = valuation?.fairValue ?? null;
  const gap = valuation?.gapPct ?? null;
  const importTotal = quote?.total ?? null;
  const monthly = tco?.monthly ?? null;
  const marketPoints = market?.series ?? [];
  const marketLine = marketPoints.map((point) => point.avgPrice).filter((value): value is number => value != null);
  const marketMonths = marketPoints.slice(-6).map((point) => point.label.replace('۱۴۰', '').trim());
  const visibleCategories = (market?.categories ?? []).filter((category) => category.count > 0);

  const recommendation = useMemo(() => {
    if (!selected) {
      return {
        type: 'neutral' as const,
        badge: 'انتخاب خودرو',
        title: 'برای شروع یک خودرو انتخاب کن',
        text: 'از گزینه‌های تطبیق یا آگهی‌های بازار یک خودرو انتخاب کن تا ارزش‌گذاری، هزینه مالکیت و تصمیم نهایی ساخته شود.',
      };
    }
    if (!valuation || valuation.method === 'insufficient' || fairValue == null) {
      return {
        type: 'neutral' as const,
        badge: 'داده کافی نیست',
        title: 'برای این خودرو ارزش‌گذاری قابل اتکا نداریم',
        text: 'نمونه‌ی فعال کافی برای این مدل وجود ندارد. می‌توانی به بازار نگاه کنی یا برای ثبت آگهی و هشدار قیمت اقدام کنی.',
      };
    }
    if (gap != null && gap > 3) {
      return {
        type: 'wait' as const,
        badge: 'چانه بزن',
        title: `قیمت درخواستی ${pct(gap)} بالاتر از ارزش منصفانه است`,
        text: 'قیمت این آگهی از بازه‌ی برآوردی بالاتر است. اگر فوری نیستی، با استناد به نمونه‌های مشابه وارد مذاکره شو.',
      };
    }
    if (gap != null && gap < -3 && (score ?? 0) >= 65) {
      return {
        type: 'buy' as const,
        badge: 'بخر',
        title: `قیمت ${pct(gap)} زیر ارزش برآوردی؛ گزینه‌ی مناسب`,
        text: 'این گزینه هم با بودجه و هم با ارزش بازار هم‌خوان است. وضعیت بدنه و سابقه‌ی سرویس را قبل از پرداخت بررسی کن.',
      };
    }
    if (selected && importTotal != null && importTotal < selected.priceToman * 0.95) {
      return {
        type: 'buy' as const,
        badge: 'واردات را بررسی کن',
        title: 'هزینه‌ی واردات از خرید داخلی کمتر است',
        text: 'این نتیجه بدون احتساب ریسک قطعات، زمان تحویل و هزینه‌های پنهان است. نرخ‌نامه و منبع ارزی را قبل از تصمیم بررسی کن.',
      };
    }
    return {
      type: 'wait' as const,
      badge: 'بررسی بیشتر',
      title: 'گزینه در محدوده‌ی ارزش است',
      text: 'اختلاف قیمت با ارزش منصفانه کم است. برای انتخاب نهایی، هزینه‌ی مالکیت و نمونه‌های جایگزین را مقایسه کن.',
    };
  }, [selected, valuation, fairValue, gap, score, importTotal]);

  /* Syncing the server URL and the client-side meta response into editable form state
     is an intentional external-store synchronization, not a render loop. */
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (selected || !meta.defaultListing) return;
    const listing = meta.defaultListing;
    setSelected(listing);
    setNeed(defaultNeed(listing));
    setDraft(draftFromNeed(defaultNeed(listing)));
    if (!marketCategory && listing.rootCategorySlug) setMarketCategory(listing.rootCategorySlug);
  }, [meta.defaultListing, selected, marketCategory]);

  useEffect(() => {
    if (!selected) return;
    const nextProfile = profileFromListing(selected);
    setProfile(nextProfile);
    setValuationForm(formFromListing(selected));
    setTcoInput((previous) => ({ ...previous, priceToman: selected.priceToman, modelId: selected.modelId }));
  }, [selected]);

  useEffect(() => {
    document.body.setAttribute('data-decision-mode', mode);
    return () => {
      document.body.removeAttribute('data-decision-mode');
    };
  }, [mode]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const nextMode = params.get('mode');
    if (nextMode && nextMode in MODE_COPY) setMode(nextMode as DecisionMode);
    const nextRange = Number(params.get('range'));
    if ([3, 6, 12, 24].includes(nextRange)) setRange(nextRange);
    const nextCategory = params.get('category');
    if (nextCategory) setMarketCategory(nextCategory);
    const nextProvince = params.get('province');
    if (nextProvince) setProvince(nextProvince);
    const listingSlug = params.get('listing');
    const fromUrlListing = meta.sampleListings.find((listing) => listing.slug === listingSlug);
    if (fromUrlListing) setSelected(fromUrlListing);
    const nextBudget = Number(params.get('budget'));
    const nextBody = params.get('body')?.split(',').filter(Boolean) ?? [];
    const nextFuel = params.get('fuel')?.split(',').filter(Boolean) ?? [];
    const nextGear = params.get('gear') ?? '';
    if (nextBudget || nextBody.length || nextFuel.length || nextGear) {
      setNeed((previous) => ({
        ...previous,
        budgetToman: nextBudget ? nextBudget * 1_000_000 : previous.budgetToman,
        bodyTypes: nextBody,
        fuels: nextFuel,
        transmission: nextGear || undefined,
      }));
    }
    if (nextMode) {
      window.setTimeout(() => {
        const target = MODE_COPY[nextMode as DecisionMode]?.target;
        if (target) document.getElementById(target)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 350);
    }
    setUrlReady(true);
  }, [meta.sampleListings]);

  useEffect(() => {
    if (!urlReady) return;
    const params = new URLSearchParams();
    params.set('mode', mode);
    params.set('range', String(range));
    if (marketCategory) params.set('category', marketCategory);
    if (province) params.set('province', province);
    if (need.budgetToman) params.set('budget', String(Math.round(need.budgetToman / 1_000_000)));
    if (need.bodyTypes?.length) params.set('body', need.bodyTypes.join(','));
    if (need.fuels?.length) params.set('fuel', need.fuels.join(','));
    if (need.transmission) params.set('gear', need.transmission);
    if (selected) params.set('listing', selected.slug);
    const query = params.toString();
    window.history.replaceState({}, '', `${window.location.pathname}${query ? `?${query}` : ''}`);
  }, [mode, range, marketCategory, province, need, selected, urlReady]);

  /* eslint-enable react-hooks/set-state-in-effect */

  useEffect(() => {
    const handler = () => {
      const offset = 150;
      let active: SectionId = 'overview';
      SECTION_IDS.forEach((id) => {
        const element = document.getElementById(id);
        if (element && element.getBoundingClientRect().top <= offset) active = id;
      });
      setActiveSection(active);
    };
    handler();
    window.addEventListener('scroll', handler, { passive: true });
    return () => window.removeEventListener('scroll', handler);
  }, []);

  const scrollTo = (id: SectionId | string) => {
    const element = document.getElementById(id);
    if (!element) return;
    setActiveSection(id as SectionId);
    element.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const selectListing = (listing: DecisionListing) => {
    setSelected(listing);
  };

  const openNeed = () => {
    setDraft(draftFromNeed(need));
    setNeedOpen(true);
    scrollTo('overview');
  };

  const applyNeed = () => {
    setNeed({
      budgetToman: draft.budgetMillion * 1_000_000,
      bodyTypes: draft.body,
      fuels: draft.fuel,
      transmission: draft.gear || undefined,
      priorities: [draft.priority],
      provinceSlug: draft.province || undefined,
    });
    if (draft.province) setProvince(draft.province);
    setNeedOpen(false);
  };

  const applyValuationForm = () => {
    if (!selected) return;
    setProfile({
      categorySlug: selected.categorySlug,
      modelId: selected.modelId,
      year: valuationForm.year ? Number(valuationForm.year) : undefined,
      mileage: valuationForm.mileage ? Number(valuationForm.mileage) : undefined,
      condition: valuationForm.condition,
      painted: valuationForm.painted,
      serviceHistory: valuationForm.serviceHistory,
      provinceSlug: selected.provinceSlug ?? undefined,
      askingPriceToman: selected.priceToman,
    });
  };

  const selectModel = (id: string) => {
    const group = meta.models.find((model) => model.id === id);
    if (group) selectListing(group.sampleListing);
  };

  const share = async () => {
    const url = window.location.href;
    try {
      if (navigator.share) {
        await navigator.share({ title: 'اتاق تصمیم بازار — تیم دیسیژن', url });
      } else {
        await navigator.clipboard.writeText(url);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1600);
      }
    } catch {
      try {
        await navigator.clipboard.writeText(url);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1600);
      } catch {
        // clipboard may be unavailable; keep the button silent.
      }
    }
  };

  const currentRate = importInput.exchangeRateToman;
  const domesticPrice = selected?.priceToman ?? null;
  const importDeltaPct =
    domesticPrice && importTotal ? Math.round(((importTotal - domesticPrice) / domesticPrice) * 1000) / 10 : null;
  const marketError = marketQuery.isError;
  const matchError = matchQuery.isError;
  const valuationError = valuationQuery.isError;
  const tcoError = tcoQuery.isError;
  const importError = importQuery.isError;

  return (
    <div className="dc-page">
      <Breadcrumbs />

      <section className="dc-hero">
        <div>
          <span className="dc-eyebrow"><i className="dc-pulse" /> DECISION CENTER · نسخه ۲</span>
          <h1 className="dc-title">از بازار تا <em>تصمیم</em></h1>
          <p className="dc-lede">
            بازار، ارزش خودرو، تطبیق نیاز و هزینه واردات — <strong>یک صفحه، یک گزارش، یک تصمیم</strong>. هر عدد
            منبع، بازه و نمونه‌ی خودش را دارد و محاسبات پول در سرور انجام می‌شود.
          </p>
          <div className="dc-trust">
            <span><Check className="h-3 w-3" /> منبع داده قابل ردیابی</span>
            <span><BarChart3 className="h-3 w-3" /> تحلیل مبتنی بر نمونه</span>
            <span><Info className="h-3 w-3" /> قیمت درخواستی، نه معامله</span>
          </div>
        </div>
        <div className="dc-meta">
          <div className="dc-live"><i className="dc-pulse" style={{ background: 'var(--color-success)', boxShadow: '0 0 0 4px color-mix(in srgb, var(--color-success) 12%, transparent)' }} /> بر اساس داده ثبت‌شده</div>
          <div className="dc-updated">آخرین به‌روزرسانی: <strong>{formatDateTime(market?.generatedAt)}</strong></div>
          <div className="dc-updated">نمونه‌ی فعلی: <strong>{fa(meta.coverage.activeListings)} آگهی فعال</strong></div>
          <div className="dc-meta-actions">
            <button type="button" className="icon-btn" onClick={share} aria-label="اشتراک‌گذاری گزارش">
              {copied ? <Check /> : <Share2 />}
            </button>
            <button type="button" className="icon-btn" onClick={() => window.print()} aria-label="چاپ یا ذخیره PDF">
              <Printer />
            </button>
            <button type="button" className="icon-btn" onClick={() => window.print()} aria-label="چاپ گزارش">
              <Package />
            </button>
          </div>
        </div>
      </section>

      <div className="dc-mode-label">
        <div>
          <h2>قراره چه تصمیمی بگیری؟</h2>
          <p>همه‌ی ابزارها در همین صفحه‌اند؛ حالت انتخابی، بخش مرتبط را جلو می‌آورد.</p>
        </div>
        <span className="dc-chip primary">{fa(visibleCategories.length)} دسته‌ی فعال</span>
      </div>
      <div className="dc-modes" role="tablist" aria-label="نوع تصمیم">
        {(['buy', 'sell', 'import'] as const).map((item) => {
          const Icon = item === 'buy' ? Car : item === 'sell' ? Tag : Ship;
          let stat = `${fa(meta.coverage.activeListings)} آگهی فعال`;
          if (item === 'sell' && market?.kpis.avgPrice) stat = `میانگین ${compactToman(market.kpis.avgPrice, false)}`;
          if (item === 'import') stat = `نرخ ارز ${fa(importInput.exchangeRateToman)} · ${rateVersionLabel(meta.rates.import.version, meta.rates.import.effectiveFrom)}`;
          return (
            <button
              key={item}
              type="button"
              role="tab"
              data-mode={item}
              aria-selected={mode === item}
              className={`dc-mode${mode === item ? ' active' : ''}`}
              onClick={() => {
                setMode(item);
                scrollTo(MODE_COPY[item].target);
              }}
            >
              <span className={`dc-mode-icon${mode === item ? ' chrome-surface' : ''}`}><Icon /></span>
              <span>
                <b>{MODE_COPY[item].title}</b>
                <small>{MODE_COPY[item].sub}</small>
                <span className="dc-mode-stat">{stat}</span>
              </span>
            </button>
          );
        })}
      </div>
      <div className="dc-analyze">
        <button
          type="button"
          onClick={() => {
            setMode('analyze');
            scrollTo('market');
          }}
        >
          فقط می‌خوام بازار را تحلیل کنم ←
        </button>
      </div>

      <div className="dc-sticky">
        <div className="dc-context">
          <div className="dc-ctx">
            <label>بودجه</label>
            <b>{budgetLabel(need.budgetToman ?? 0)} تومان</b>
            <input
              className="dc-range chrome-surface"
              type="range"
              min={200}
              max={8000}
              step={50}
              value={Math.round((need.budgetToman ?? 0) / 1_000_000)}
              aria-label="بودجه (میلیون تومان)"
              onChange={(event) => {
                const value = Number(event.target.value) * 1_000_000;
                setNeed((previous) => ({ ...previous, budgetToman: value }));
              }}
            />
          </div>
          <div className="dc-ctx">
            <label>استان</label>
            <select
              value={province ?? ''}
              onChange={(event) => setProvince(event.target.value || undefined)}
              style={{ background: 'transparent', border: 0, color: 'inherit', font: 'inherit', padding: 0, maxWidth: '7rem' }}
              aria-label="استان"
            >
              <option value="">همه</option>
              {meta.provinces.map((item) => <option value={item.slug} key={item.slug}>{item.name}</option>)}
            </select>
          </div>
          <div className="dc-ctx dc-rate-field">
            <label>نرخ ارز</label>
            <b>{fa(importInput.exchangeRateToman)} تومان</b>
          </div>
          <div className="dc-ctx dc-ctx-car">
            <label>خودروی انتخابی</label>
            <div className="dc-ctx-car-line">
              {selected?.primaryImage ? <Image src={selected.primaryImage} alt="" width={28} height={22} /> : <Car className="h-4 w-4 text-muted-foreground" />}
              <b>{selected?.title.split('،')[0] ?? 'انتخاب نشده'}</b>
            </div>
          </div>
          <div className="dc-ctx-actions">
            <button type="button" className="btn btn-glass btn-sm" onClick={openNeed}>ویرایش نیاز</button>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => scrollTo('decision')}>تصمیم</button>
          </div>
        </div>
        <nav className="dc-section-nav" aria-label="بخش‌های گزارش">
          {([
            ['overview', 'خلاصه'],
            ['market', 'بازار'],
            ['match', 'تطبیق'],
            ['valuation', 'ارزش‌گذاری'],
            ['tco', 'هزینه مالکیت'],
            ['import', 'واردات'],
            ['decision', 'تصمیم'],
          ] as const).map(([id, label]) => (
            <button key={id} type="button" className={`dc-nav-btn${activeSection === id ? ' active' : ''}`} onClick={() => scrollTo(id)}>
              {label}
            </button>
          ))}
        </nav>
      </div>

      <div className="dc-workspace">
        <main className="dc-main">
          {/* overview */}
          <section className="dc-block" id="overview">
            <SectionHead
              kicker="۰۰ · خلاصه"
              title="خودروی انتخابی و نیاز تو"
              subtitle="مبتنی بر بودجه، سبک استفاده و اولویت‌هایت — قابل تغییر در همین صفحه."
              side={score != null ? <span className="dc-badge good">تطبیق {fa(score)}٪</span> : <span className="dc-badge neutral">در انتظار انتخاب</span>}
            />
            {selected ? (
              <>
                <div className="dc-selected dc-card">
                  {selected.primaryImage ? (
                    <span className="dc-selected-media">
                      <Image src={selected.primaryImage} alt={selected.title} fill sizes="120px" className="object-cover" />
                    </span>
                  ) : (
                    <div className="dc-skeleton" style={{ width: '7.5rem', height: '5.3rem' }} />
                  )}
                  <div>
                    <div className="dc-selected-meta"><span>{selected.categoryName}</span><i /><span>{selected.provinceName ?? selected.cityName ?? 'نامشخص'}</span></div>
                    <h3>{selected.title}</h3>
                    <div className="dc-selected-meta">{listingSubtitle(selected)}</div>
                    <div className="dc-selected-price"><b className="dc-num">{compactToman(selected.priceToman, false)}</b><span>تومان</span>{gap != null ? <span className={gapClass(gap)}>{pct(gap)} نسبت به ارزش</span> : null}</div>
                    <div className="dc-selected-tags">
                      <span className="dc-chip primary">{selected.categoryName}</span>
                      {selected.fuelType ? <span className="dc-chip">{selected.fuelType}</span> : null}
                      {selected.gearbox ? <span className="dc-chip">{selected.gearbox}</span> : null}
                      {selected.bodyCondition ? <span className="dc-chip">{selected.bodyCondition}</span> : null}
                    </div>
                  </div>
                  <div>
                    {score != null ? <ScoreRing value={score} label="امتیاز تطبیق" /> : <span className="dc-badge neutral">امتیاز پس از تطبیق</span>}
                  </div>
                </div>
                <div className="dc-candidate-chips">
                  {(match?.candidates.length ? match.candidates.map((candidate) => candidate.sampleListing) : meta.sampleListings.slice(0, 6)).map((listing) => {
                    const candidate = match?.candidates.find((item) => item.sample.id === listing.id);
                    return (
                      <button
                        key={listing.id}
                        type="button"
                        className={`dc-cand-chip${selected.id === listing.id ? ' active' : ''}`}
                        onClick={() => selectListing(listing)}
                      >
                        <b>{listing.title.split('،')[0]}</b>
                        {candidate ? <span className="score">{fa(candidate.score)}٪</span> : null}
                      </button>
                    );
                  })}
                </div>
              </>
            ) : (
              <Empty title="هنوز آگهی فعالی برای انتخاب نیست" text="بازار واردات و ماشین‌حساب هزینه هنوز قابل استفاده‌اند. با ثبت اولین آگهی، این بخش کامل می‌شود." />
            )}

            <div className="dc-need dc-card">
              <div className="dc-need-head" onClick={() => setNeedOpen((previous) => !previous)} role="button" tabIndex={0} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') setNeedOpen((previous) => !previous); }}>
                <div>
                  <b>نیاز تو</b>{' '}
                  <span>
                    · بودجه {budgetLabel(need.budgetToman ?? 0)} · {need.bodyTypes?.length ? need.bodyTypes.map((slug) => BODY_OPTIONS.find((item) => item.slug === slug)?.label ?? slug).join(' یا ') : 'همه بدنه‌ها'} · {need.fuels?.length ? need.fuels.join(' / ') : 'همه سوخت‌ها'}
                  </span>
                </div>
                <span style={{ color: 'var(--color-primary)', fontWeight: 600 }}>{needOpen ? 'بستن ↑' : 'ویرایش ↓'}</span>
              </div>
              <div className="dc-need-chips">
                <span className="dc-chip primary">بودجه {budgetLabel(need.budgetToman ?? 0)}</span>
                <span className="dc-chip">{need.bodyTypes?.length ? `${need.bodyTypes.length} بدنه` : 'همه بدنه‌ها'}</span>
                <span className="dc-chip">{need.transmission ?? 'همه گیربکس‌ها'}</span>
                <span className="dc-chip">{PRIORITY_OPTIONS.find((item) => item.value === need.priorities?.[0])?.label ?? 'اقتصاد'}</span>
                <span className="dc-chip">{province ? meta.provinces.find((item) => item.slug === province)?.name : 'همه استان‌ها'}</span>
              </div>
              <div className={`dc-need-panel${needOpen ? ' open' : ''}`}>
                <div className="dc-need-grid">
                  <div className="dc-field">
                    <label>بودجه (میلیون تومان)</label>
                    <input className="dc-range chrome-surface" type="range" min={200} max={8000} step={50} value={draft.budgetMillion} onChange={(event) => setDraft((previous) => ({ ...previous, budgetMillion: Number(event.target.value) }))} />
                    <span style={{ fontSize: '0.6rem', color: 'var(--color-muted-foreground)' }}>{fa(draft.budgetMillion)} میلیون تومان</span>
                  </div>
                  <div className="dc-field">
                    <label>اولویت اصلی</label>
                    <div className="dc-chips">
                      {PRIORITY_OPTIONS.map((item) => (
                        <button key={item.value} type="button" className={draft.priority === item.value ? 'on' : ''} onClick={() => setDraft((previous) => ({ ...previous, priority: item.value }))}>{item.label}</button>
                      ))}
                    </div>
                  </div>
                  <div className="dc-field">
                    <label>بدنه</label>
                    <div className="dc-chips">
                      {BODY_OPTIONS.map((item) => (
                        <button key={item.slug} type="button" className={draft.body.includes(item.slug) ? 'on' : ''} onClick={() => setDraft((previous) => ({ ...previous, body: previous.body.includes(item.slug) ? previous.body.filter((slug) => slug !== item.slug) : [...previous.body, item.slug] }))}>{item.label}</button>
                      ))}
                    </div>
                  </div>
                  <div className="dc-field">
                    <label>سوخت</label>
                    <div className="dc-chips">
                      {FUEL_OPTIONS.map((fuel) => (
                        <button key={fuel} type="button" className={draft.fuel.includes(fuel) ? 'on' : ''} onClick={() => setDraft((previous) => ({ ...previous, fuel: previous.fuel.includes(fuel) ? previous.fuel.filter((item) => item !== fuel) : [...previous.fuel, fuel] }))}>{fuel}</button>
                      ))}
                    </div>
                  </div>
                  <div className="dc-field">
                    <label>گیربکس</label>
                    <div className="dc-chips">
                      {GEAR_OPTIONS.map((gear) => (
                        <button key={gear} type="button" className={draft.gear === gear ? 'on' : ''} onClick={() => setDraft((previous) => ({ ...previous, gear: previous.gear === gear ? '' : gear }))}>{gear}</button>
                      ))}
                    </div>
                  </div>
                  <div className="dc-field">
                    <label>استان</label>
                    <select value={draft.province} onChange={(event) => setDraft((previous) => ({ ...previous, province: event.target.value }))}>
                      <option value="">همه استان‌ها</option>
                      {meta.provinces.map((item) => <option key={item.slug} value={item.slug}>{item.name}</option>)}
                    </select>
                  </div>
                </div>
                <div className="dc-need-actions">
                  <button type="button" className="btn btn-glass btn-sm" onClick={() => setNeedOpen(false)}>بستن</button>
                  <button type="button" className="btn btn-primary btn-sm" onClick={applyNeed}>به‌روزرسانی پیشنهادها</button>
                </div>
              </div>
            </div>
          </section>

          {/* market */}
          <section className="dc-block" id="market">
            <SectionHead
              kicker="۰۱ · بازار"
              title={<>نبض بازار {market?.scope.category ? <span style={{ color: 'var(--color-muted-foreground)', fontWeight: 400, fontSize: '0.8rem' }}>· {visibleCategories.find((item) => item.slug === marketCategory)?.name ?? ''}</span> : null}</>}
              subtitle="میانگین قیمت درخواستی آگهی‌های منتشرشده — نه قیمت معامله."
              side={
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                  <select
                    className="dc-field"
                    value={marketCategory ?? ''}
                    onChange={(event) => setMarketCategory(event.target.value || undefined)}
                    aria-label="دسته بازار"
                    style={{ border: '1px solid var(--color-border-subtle)', background: 'var(--color-surface-2)', borderRadius: '0.45rem', padding: '0.3rem 0.4rem', fontSize: '0.6rem', color: 'var(--color-foreground)' }}
                  >
                    <option value="">همه دسته‌ها</option>
                    {meta.categories.map((item) => <option key={item.slug} value={item.slug}>{item.name}</option>)}
                  </select>
                  <div className="dc-seg">
                    {[3, 6, 12, 24].map((value) => (
                      <button key={value} type="button" aria-pressed={range === value} onClick={() => setRange(value)}>{value === 12 ? '۱ سال' : `${fa(value)} ماه`}</button>
                    ))}
                  </div>
                </div>
              }
            />
            {marketError ? (
              <Empty title="داده‌ی بازار دریافت نشد" text="اتصال به سرور را بررسی کن و دوباره تلاش کن." action={<button type="button" className="btn btn-glass btn-sm" onClick={() => marketQuery.refetch()}>تلاش دوباره</button>} />
            ) : !market ? (
              <Skeleton height={180} />
            ) : (
              <>
                {market.warnings.length ? (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem', marginBottom: '0.5rem' }}>
                    {market.warnings.map((warning) => <span className="dc-badge warn" key={warning}>{warning}</span>)}
                  </div>
                ) : null}
                <div className="dc-kpi-grid">
                  <Kpi label="میانگین قیمت روز" value={market.kpis.avgPrice != null ? compactToman(market.kpis.avgPrice, false) : '—'} unit="تومان" foot={`${fa(market.coverage.activeListings)} آگهی فعال`} spark={marketLine} />
                  <Kpi label="میانه قیمت" value={market.kpis.medianPrice != null ? compactToman(market.kpis.medianPrice, false) : '—'} unit="تومان" foot="نیمی از آگهی‌ها زیر این عدد" />
                  <Kpi label="تغییر آخرین ماه" value={market.kpis.changePct != null ? pct(market.kpis.changePct) : '—'} foot="مقایسه با ماه قبل" valueClassName={market.kpis.changePct != null ? (market.kpis.changePct >= 0 ? 'dc-up' : 'dc-down') : ''} />
                  <Kpi label="آگهی فعال" value={fa(market.kpis.activeListings)} unit="آگهی" foot={`${fa(market.kpis.new7d)} تازه در ۷ روز`} />
                </div>
                <div className="dc-grid-2">
                  <ChartCard
                    title={`روند قیمت ${market.scope.category ? 'دسته' : 'بازار'}`}
                    subtitle="میانگین قیمت درخواستی · کوهورت ماه انتشار"
                    badge={market.kpis.changePct != null ? <span className={market.kpis.changePct >= 0 ? 'dc-badge good' : 'dc-badge bad'}>{pct(market.kpis.changePct)}</span> : null}
                    footer={<><div className="dc-legend"><span><i /> میانگین ماهانه</span><span><i className="dash" /> میانگین متحرک</span></div><span>تومان</span></>}
                    source="آگهی‌های منتشرشده · حداقل نمونه ۵ آگهی در هر ماه"
                  >
                    <TrendChart points={market.series} />
                  </ChartCard>
                  <ChartCard title="حرارت بازار" subtitle="تغییر ماهانه قیمت دسته‌ها">
                    <Heatmap rows={market.heatmap} months={marketMonths} />
                    <div className="dc-source">درصد تغییر میانگین قیمت درخواستی نسبت به ماه قبل</div>
                  </ChartCard>
                </div>
                <div className="dc-grid-2e dc-mt">
                  <ChartCard title="توزیع قیمت" subtitle="سهم آگهی‌ها در هر بازه" badge={<span className="dc-badge neutral">تمرکز بازار</span>}>
                    <Histogram bins={market.distribution} median={market.kpis.medianPrice} />
                  </ChartCard>
                  <ChartCard title="عرضه در استان‌ها" subtitle="سهم آگهی‌های فعال">
                    <BarList items={(market.provinces ?? []).map((item) => ({ label: item.name, value: item.count, display: `${fa(item.share, 1)}٪` }))} />
                    <div className="dc-source">۶ استان با بیشترین عرضه</div>
                  </ChartCard>
                </div>
                <div className="dc-mt">
                  <ChartCard title="مقایسه دسته‌ها" subtitle="میانگین قیمت روز و تغییر آخرین ماه" badge={<span className="dc-badge neutral">{fa(visibleCategories.length)} دسته‌ی فعال</span>}>
                    <div className="dc-candidate-grid" style={{ marginBottom: 0 }}>
                      {visibleCategories.map((category) => (
                        <button
                          key={category.slug}
                          type="button"
                          className={`dc-candidate${marketCategory === category.slug ? ' active' : ''}`}
                          onClick={() => setMarketCategory(category.slug)}
                        >
                          <div className="dc-candidate-top">
                            <span className="dc-candidate-name">{category.name}</span>
                            <span className={category.changePct != null && category.changePct >= 0 ? 'dc-candidate-score dc-up' : 'dc-candidate-score dc-down'}>{category.changePct != null ? pct(category.changePct) : '—'}</span>
                          </div>
                          <div className="dc-candidate-price">{fa(category.count)} آگهی فعال</div>
                          <div className="dc-candidate-reason">میانگین: {compactToman(category.avgPrice)}</div>
                          <div className="dc-candidate-badges"><span className="dc-badge neutral">میانه {compactToman(category.medianPrice, false)}</span></div>
                        </button>
                      ))}
                    </div>
                    <div className="dc-source">با انتخاب هر دسته، نمودارها و KPIهای بالا به‌روزرسانی می‌شوند</div>
                  </ChartCard>
                </div>
                {market.opportunities.length ? (
                  <div className="dc-mt">
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.4rem' }}>
                      <h3 className="dc-chart-title">فرصت‌های زیر قیمت بازار</h3>
                      <span className="dc-badge good">{fa(market.opportunities.length)} مورد</span>
                    </div>
                    <div className="dc-candidate-grid">
                      {market.opportunities.slice(0, 3).map((listing) => (
                        <button key={listing.id} type="button" className="dc-candidate" onClick={() => selectListing(listing)}>
                          <div className="dc-candidate-top"><span className="dc-candidate-name">{listing.title.split('،')[0]}</span><span className="dc-candidate-score">{pct(listing.discountPct)}</span></div>
                          <div className="dc-candidate-price">{compactToman(listing.priceToman)} · {listing.provinceName ?? ''}</div>
                          <div className="dc-candidate-reason">پایین‌تر از میانه‌ی دسته</div>
                          <div className="dc-candidate-badges"><span className="dc-badge good">{pct(listing.discountPct)} زیر میانه</span></div>
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null}
              </>
            )}
          </section>

          {/* match */}
          <section className="dc-block" id="match">
            <SectionHead
              kicker="۰۲ · تطبیق"
              title="کدام گزینه به نیاز تو نزدیک‌تر است؟"
              subtitle="امتیاز ترکیبی از بودجه، ارزش بازار، وضعیت، عرضه و اولویت — نه یک عدد جادویی."
              side={<span className="dc-badge neutral">{fa(match?.candidates.length ?? 0)} گزینه</span>}
            />
            {matchError ? (
              <Empty title="پیشنهادها دریافت نشد" text="دوباره تلاش کن یا فیلترهای نیاز را تغییر بده." action={<button type="button" className="btn btn-glass btn-sm" onClick={() => matchQuery.refetch()}>تلاش دوباره</button>} />
            ) : matchQuery.isPending ? (
              <Skeleton height={150} />
            ) : match?.candidates.length ? (
              <>
                {match.warning ? <div className="dc-badge warn" style={{ marginBottom: '0.5rem' }}>{match.warning}</div> : null}
                <div className="dc-candidate-grid">
                  {match.candidates.slice(0, 3).map((candidate) => (
                    <CandidateCard key={candidate.key} candidate={candidate} active={selected?.id === candidate.sample.id} onSelect={() => selectListing(candidate.sampleListing)} />
                  ))}
                </div>
                <div className="dc-grid-2e">
                  <ChartCard title="مقایسه معیارها" subtitle="امتیاز ۰ تا ۱۰۰ · سه گزینه">
                    <div style={{ display: 'flex', justifyContent: 'center', padding: '0.25rem 0' }}>
                      <RadarChart
                        size={250}
                        categories={['بودجه', 'ارزش', 'وضعیت', 'عرضه', 'اولویت']}
                        series={match.candidates.slice(0, 3).map((candidate, index) => ({
                          label: candidate.title.split('،')[0],
                          data: [candidate.scoreBreakdown.budget, candidate.scoreBreakdown.value, candidate.scoreBreakdown.condition, candidate.scoreBreakdown.supply, candidate.scoreBreakdown.priorities],
                          color: ['var(--color-primary)', 'var(--color-amber)', 'var(--color-success)'][index],
                        }))}
                      />
                    </div>
                  </ChartCard>
                  <ChartCard title="ترکیب امتیاز" subtitle={selectedCandidate ? selectedCandidate.title.split('،')[0] : 'یک گزینه را انتخاب کن'}>
                    {selectedCandidate ? <ScoreStack candidate={selectedCandidate} /> : <Empty title="گزینه‌ای انتخاب نشده" text="از کارت‌های بالا یک خودرو را انتخاب کن." />}
                  </ChartCard>
                </div>
              </>
            ) : (
              <Empty title="با این فیلترها گزینه‌ای پیدا نشد" text="بودجه یا بدنه/سوخت را تغییر بده تا گزینه‌های بیشتری ببینی." action={<button type="button" className="btn btn-glass btn-sm" onClick={openNeed}>ویرایش نیاز</button>} />
            )}
          </section>

          {/* valuation */}
          <section className="dc-block" id="valuation">
            <SectionHead
              kicker="۰۳ · ارزش‌گذاری"
              title="این خودرو چقدر می‌ارزد؟"
              subtitle="بر پایه‌ی آگهی‌های قابل مقایسه، سال، کارکرد، وضعیت و سرویس."
              side={<span className={valuation?.confidence === 'high' ? 'dc-badge good' : valuation?.confidence === 'medium' ? 'dc-badge warn' : 'dc-badge neutral'}>{valuation ? `${valuation.confidence === 'high' ? 'اطمینان بالا' : valuation.confidence === 'medium' ? 'اطمینان متوسط' : 'اطمینان کم'} · ${fa(valuation.sampleSize)} نمونه${valuation.soldSampleSize ? ` / ${fa(valuation.soldSampleSize)} فروخته‌شده` : ''}` : 'در انتظار محاسبه'}</span>}
            />
            <div className="dc-chart-card" style={{ marginBottom: '0.7rem' }}>
              <div className="dc-chart-head">
                <div><h3 className="dc-chart-title">مشخصات خودرو</h3><p className="dc-chart-sub">مدل دارای آگهی فعال را انتخاب کن یا سال/کارکرد را دقیق‌تر کن.</p></div>
              </div>
              <div className="dc-need-grid">
                <div className="dc-field">
                  <label>مدل</label>
                  <select value={meta.models.find((model) => model.sampleListing.id === selected?.id)?.id ?? ''} onChange={(event) => selectModel(event.target.value)}>
                    <option value="">انتخاب مدل</option>
                    {meta.models.map((model) => <option key={model.id} value={model.id}>{model.title.split('،')[0]} · {faYear(model.year)}</option>)}
                  </select>
                </div>
                <div className="dc-field"><label>سال</label><input type="number" value={valuationForm.year} onChange={(event) => setValuationForm((previous) => ({ ...previous, year: event.target.value }))} placeholder="۱۴۰۲" /></div>
                <div className="dc-field"><label>کارکرد (کیلومتر)</label><input type="number" value={valuationForm.mileage} onChange={(event) => setValuationForm((previous) => ({ ...previous, mileage: event.target.value }))} placeholder="۲۸٬۵۰۰" /></div>
                <div className="dc-field">
                  <label>وضعیت</label>
                  <select value={valuationForm.condition} onChange={(event) => setValuationForm((previous) => ({ ...previous, condition: event.target.value as ValuationForm['condition'] }))}>
                    <option value="excellent">عالی</option><option value="good">خوب</option><option value="fair">متوسط</option><option value="needs_work">نیاز به تعمیر</option>
                  </select>
                </div>
                <div className="dc-field"><label>سابقه سرویس</label><div className="dc-chips"><button type="button" className={valuationForm.serviceHistory ? 'on' : ''} onClick={() => setValuationForm((previous) => ({ ...previous, serviceHistory: !previous.serviceHistory }))}>سرویس کامل</button></div></div>
                <div className="dc-field"><label>رنگ‌شدگی</label><div className="dc-chips"><button type="button" className={valuationForm.painted ? 'on' : ''} onClick={() => setValuationForm((previous) => ({ ...previous, painted: !previous.painted }))}>دارد</button></div></div>
              </div>
              <div className="dc-need-actions"><button type="button" className="btn btn-primary btn-sm" onClick={applyValuationForm} disabled={!selected}>محاسبه ارزش</button></div>
            </div>
            {valuationError ? (
              <Empty title="ارزش‌گذاری انجام نشد" text="دوباره تلاش کن." action={<button type="button" className="btn btn-glass btn-sm" onClick={() => valuationQuery.refetch()}>تلاش دوباره</button>} />
            ) : valuationQuery.isPending ? (
              <Skeleton height={120} />
            ) : valuation && valuation.method === 'insufficient' ? (
              <Empty title="برای این خودرو داده‌ی کافی نداریم" text={valuation.message ?? 'نمونه‌ی فعال کافی برای ارزش‌گذاری وجود ندارد.'} />
            ) : valuation && valuation.fairValue != null ? (
              <>
                <div className="dc-val-card dc-card">
                  <div className="dc-val-top">
                    <div>
                      <div className="dc-val-main"><b className="dc-num">{compactToman(valuation.fairValue, false)}</b><span>تومان ارزش منصفانه</span>{valuation.gapPct != null ? <span className={gapClass(valuation.gapPct)}>{pct(valuation.gapPct)} نسبت به قیمت</span> : null}</div>
                      <div className="dc-val-sub">بازه‌ی برآوردی {compactToman(valuation.p25, false)} تا {compactToman(valuation.p75, false)} · {fa(valuation.sampleSize)} نمونه‌ی قابل مقایسه{valuation.soldSampleSize ? ` (${fa(valuation.soldSampleSize)} فروخته‌شده)` : ''}</div>
                    </div>
                    <span className="dc-badge neutral">قیمت درخواستی: {compactToman(selected?.priceToman ?? null, false)}</span>
                  </div>
                  <ValuationTrack low={valuation.p25} fair={valuation.fairValue} high={valuation.p75} asking={selected?.priceToman ?? null} />
                </div>
                <div className="dc-grid-2">
                  <ChartCard title="نقشه‌ی آگهی‌های مشابه" subtitle="قیمت × کارکرد · توپر: فعال، کمرنگ: فروخته‌شده" badge={<span className="dc-badge neutral">ستاره: خودروی تو</span>}>
                    <ScatterPlot comparables={valuation.comparables} selected={selected ? { mileage: profile?.mileage ?? selected.mileage ?? 0, price: selected.priceToman, title: selected.title } : null} fair={valuation.fairValue} />
                  </ChartCard>
                  <ChartCard title="تعدیل ارزش" subtitle="از میانه بازار تا ارزش این خودرو">
                    <FactorChart items={valuation.adjustments} />
                    <div className="dc-factor-foot"><span>میانه‌ی نمونه‌ها</span><span>ارزش منصفانه <b className="dc-num">{compactToman(valuation.fairValue, false)}</b></span></div>
                  </ChartCard>
                </div>
                <div className="dc-mt">
                  <ChartCard title="آگهی‌های قابل مقایسه" subtitle="نزدیک‌ترین نمونه‌ها به خودروی انتخابی">
                    <table className="dc-mini-table">
                      <thead><tr><th>آگهی</th><th>سال</th><th>کارکرد</th><th>قیمت</th><th>اختلاف</th></tr></thead>
                      <tbody>
                        {valuation.comparables.slice(0, 6).map((listing) => {
                          const price = listing.sold ? listing.soldPriceToman ?? listing.priceToman : listing.priceToman;
                          const diff = valuation.fairValue ? ((price - valuation.fairValue) / valuation.fairValue) * 100 : null;
                          return (
                            <tr key={listing.id}>
                              <td className="name">{listing.title}{listing.sold ? ' · فروخته‌شده' : ''}</td>
                              <td>{faYear(listing.year)}</td>
                              <td>{listing.mileage != null ? fa(listing.mileage) : '—'}</td>
                              <td>{compactToman(price, false)}</td>
                              <td className={diff != null && diff <= 0 ? 'good' : 'bad'}>{diff != null ? pct(diff) : '—'}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                    <div className="dc-source">قیمت‌ها به تومان · اختلاف نسبت به ارزش منصفانه</div>
                  </ChartCard>
                </div>
              </>
            ) : (
              <Empty title="برای محاسبه، مشخصات را کامل کن" text="مدل، سال و کارکرد را وارد کن تا ارزش‌گذاری ساخته شود." />
            )}
          </section>

          {/* tco */}
          <section className="dc-block" id="tco">
            <SectionHead
              kicker="۰۴ · هزینه مالکیت"
              title="هزینه‌ی واقعی ۵ سال"
              subtitle="استهلاک، سوخت، بیمه، نگهداری و عوارض — با فرض‌های قابل تغییر."
              side={
                <div className="dc-seg">
                  {[10_000, 20_000, 30_000].map((km) => (
                    <button key={km} type="button" aria-pressed={tcoInput.annualKm === km} onClick={() => setTcoInput((previous) => ({ ...previous, annualKm: km }))}>{fa(km / 1000)} هزار کیلومتر</button>
                  ))}
                </div>
              }
            />
            {!selected ? (
              <Empty title="برای هزینه مالکیت یک خودرو انتخاب کن" text="از بازار یا تطبیق یک آگهی انتخاب کن." />
            ) : tcoError ? (
              <Empty title="هزینه مالکیت محاسبه نشد" text="دوباره تلاش کن." />
            ) : tcoQuery.isPending || !tco ? (
              <Skeleton height={150} />
            ) : (
              <>
                <div className="dc-grid-2">
                  <ChartCard title="ترکیب هزینه در ۵ سال" subtitle="میلیون تومان · مجموع سالانه" badge={<span className="dc-badge neutral">مدل ۵ ساله</span>}>
                    <TcoBars years={tco.years} />
                  </ChartCard>
                  <ChartCard title="سهم هزینه‌ها" subtitle="مجموع ۵ سال">
                    <div className="dc-donut-wrap">
                      <Donut
                        items={[
                          { label: 'استهلاک', value: tco.years.reduce((sum, year) => sum + year.depreciation, 0), color: 'var(--color-primary)' },
                          { label: 'سوخت', value: tco.years.reduce((sum, year) => sum + year.fuel, 0), color: 'var(--color-amber)' },
                          { label: 'بیمه', value: tco.years.reduce((sum, year) => sum + year.insurance, 0), color: 'var(--color-success)' },
                          { label: 'نگهداری', value: tco.years.reduce((sum, year) => sum + year.maintenance, 0), color: 'var(--color-muted-foreground)' },
                          { label: 'عوارض', value: tco.years.reduce((sum, year) => sum + year.taxes, 0), color: 'var(--color-amber-bright)' },
                        ]}
                        centerValue={fa(tco.totalCost / 1_000_000)}
                        centerLabel="میلیون تومان"
                      />
                      <div className="dc-grid-2e" style={{ width: '100%', marginTop: '0.4rem' }}>
                        <div style={{ textAlign: 'center' }}><b className="dc-num" style={{ fontSize: '0.95rem' }}>{fa(tco.monthly / 1_000_000, 1)}</b><span style={{ display: 'block', fontSize: '0.5rem', color: 'var(--color-muted-foreground)' }}>میلیون / ماه</span></div>
                        <div style={{ textAlign: 'center' }}><b className="dc-num" style={{ fontSize: '0.95rem' }}>{tco.perKm != null ? fa(tco.perKm) : '—'}</b><span style={{ display: 'block', fontSize: '0.5rem', color: 'var(--color-muted-foreground)' }}>تومان / کیلومتر</span></div>
                      </div>
                    </div>
                  </ChartCard>
                </div>
                <div className="dc-mt">
                  <ChartCard title="حساسیت هزینه" subtitle="تأثیر تغییر هر فرض بر هزینه‌ی ۵ ساله" badge={<span className="dc-badge neutral">میلیون تومان</span>}>
                    <Tornado items={tco.sensitivity.map((item) => ({ label: item.label, low: item.low - tco.totalCost, high: item.high - tco.totalCost }))} />
                    <div className="dc-source">تغییر ±۲۰٪ در هر فرض، با ثابت‌بودن سایر فرض‌ها</div>
                  </ChartCard>
                </div>
              </>
            )}
          </section>

          {/* import */}
          <section className="dc-block" id="import">
            <SectionHead
              kicker="۰۵ · واردات"
              title="واردات یا خرید داخلی؟"
              subtitle="هزینه‌ی تمام‌شده تا پلاک، با نرخ‌نامه‌ی نسخه‌دار و قابل بازبینی."
              side={<span className="dc-badge warn">{rateVersionLabel(meta.rates.import.version, meta.rates.import.effectiveFrom)}</span>}
            />
            <div className="dc-import-grid dc-card">
              <div className="dc-field"><label>کشور مبدأ</label><select value={importInput.originCountry ?? ''} onChange={(event) => setImportInput((previous) => ({ ...previous, originCountry: event.target.value }))}><option>آلمان</option><option>فرانسه</option><option>ژاپن</option><option>کره جنوبی</option><option>چین</option><option>امارات</option></select></div>
              <div className="dc-field"><label>قیمت پایه (دلار)</label><input type="number" value={importInput.basePriceUsd} min={0} step={500} onChange={(event) => setImportInput((previous) => ({ ...previous, basePriceUsd: Number(event.target.value) }))} /></div>
              <div className="dc-field"><label>نرخ ارز (تومان)</label><input type="number" value={importInput.exchangeRateToman} min={1} step={500} onChange={(event) => setImportInput((previous) => ({ ...previous, exchangeRateToman: Number(event.target.value) }))} /></div>
              <div className="dc-field"><label>حجم موتور</label><select value={importInput.engineCc} onChange={(event) => setImportInput((previous) => ({ ...previous, engineCc: Number(event.target.value) }))}><option value={1500}>۱۰۰۰–۱۵۰۰</option><option value={2000}>۱۵۰۰–۲۰۰۰</option><option value={2500}>۲۰۰۰–۲۵۰۰</option><option value={3000}>۲۵۰۰–۳۰۰۰</option><option value={4000}>بیشتر از ۳۰۰۰</option></select></div>
              <div className="dc-field"><label>سوخت</label><select value={importInput.fuel} onChange={(event) => setImportInput((previous) => ({ ...previous, fuel: event.target.value }))}>{FUEL_OPTIONS.map((fuel) => <option key={fuel}>{fuel}</option>)}</select></div>
              <div className="dc-field"><label>وضعیت / نوع</label><select value={`${importInput.isNew ? 'new' : 'used'}-${importInput.importType}`} onChange={(event) => { const [isNew, ...type] = event.target.value.split('-'); setImportInput((previous) => ({ ...previous, isNew: isNew === 'new', importType: type.join('-') })); }}><option value="new-tarh_novin">نو · طرح نوین</option><option value="used-tarh_novin">کارکرده · طرح نوین</option><option value="new-north">نو · واردات شمال</option><option value="used-north">کارکرده · واردات شمال</option><option value="new-freezone">نو · منطقه آزاد</option><option value="used-freezone">کارکرده · منطقه آزاد</option></select></div>
            </div>
            <div className="dc-import-total"><span>هزینه‌ی تمام‌شده تا پلاک</span><b className="dc-num">{importTotal != null ? compactToman(importTotal, false) : '—'}<small>تومان</small></b></div>
            {importError ? (
              <Empty title="محاسبه واردات انجام نشد" text="ورودی‌ها را بررسی کن و دوباره تلاش کن." />
            ) : importQuery.isPending || !quote ? (
              <Skeleton height={120} />
            ) : (
              <>
                <div className="dc-grid-2">
                  <ChartCard title="آبشار هزینه واردات" subtitle="از CIF تا پلاک · تومان">
                    <Waterfall items={quote.lines.map((line) => ({ label: line.label, value: line.amount }))} />
                    <div className="dc-chart-foot"><span>نرخ مؤثر: <b>{fa(quote.effectiveRate * 100)}٪</b></span><span>{rateVersionLabel(quote.rateCard.version, quote.rateCard.effectiveFrom)}</span></div>
                  </ChartCard>
                  <ChartCard title="واردات در برابر داخلی" subtitle="هزینه‌ی تمام‌شده در برابر قیمت بازار">
                    {domesticPrice ? (
                      <>
                        <div className="dc-compare-bars">
                          <div className="dc-compare-bar"><div className="top"><span>واردات تا پلاک</span><b>{compactToman(importTotal, false)}</b></div><div className="dc-compare-track"><div className="dc-compare-fill" style={{ width: `${Math.min(100, (importTotal! / Math.max(importTotal!, domesticPrice)) * 100)}%`, background: 'var(--color-amber)' }} /></div></div>
                          <div className="dc-compare-bar"><div className="top"><span>خرید داخلی</span><b>{compactToman(domesticPrice, false)}</b></div><div className="dc-compare-track"><div className="dc-compare-fill" style={{ width: `${Math.min(100, (domesticPrice / Math.max(importTotal!, domesticPrice)) * 100)}%`, background: 'var(--color-primary)' }} /></div></div>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '0.45rem', gap: '0.3rem' }}>
                          <span className={importDeltaPct != null && importDeltaPct > 0 ? 'dc-badge bad' : 'dc-badge good'}>{importDeltaPct != null ? `${pct(importDeltaPct)} واردات نسبت به داخلی` : 'قابل مقایسه'}</span>
                          <span className="dc-source" style={{ margin: 0 }}>بدون ریسک قطعات و زمان تحویل</span>
                        </div>
                      </>
                    ) : <Empty title="برای مقایسه، یک خودرو انتخاب کن" text="هزینه‌ی واردات محاسبه شده اما قیمت داخلی مشخص نیست." />}
                    <div className="dc-source">{quote.disclaimer}</div>
                  </ChartCard>
                </div>
                <div className="dc-mt">
                  <ChartCard title="حساسیت به نرخ ارز" subtitle="هزینه‌ی تمام‌شده در نرخ‌های ۵۶ تا ۸۰ هزار تومان" badge={<span className="dc-badge neutral">نرخ فعلی: {fa(currentRate)}</span>}>
                    <SensitivityChart points={quote.sensitivity.exchangeRate} current={currentRate} />
                    <div className="dc-source">سناریو: حجم {fa(importInput.engineCc)} سی‌سی، {importInput.fuel}، {importInput.isNew ? 'نو' : 'کارکرده'}</div>
                  </ChartCard>
                </div>
              </>
            )}
          </section>

          {/* decision */}
          <section className="dc-block" id="decision">
            <SectionHead
              kicker="۰۶ · تصمیم"
              title="تصمیم‌نامه"
              subtitle="جمع‌بندی بازار، ارزش، هزینه و واردات برای یک انتخاب آگاهانه."
              side={<span className="dc-badge good">آماده‌ی تصمیم</span>}
            />
            <div className="dc-decision-grid">
              <div className="dc-decision-card dc-card">
                <span className={`dc-rec-badge ${recommendation.type === 'buy' ? 'buy' : recommendation.type === 'wait' ? 'wait' : 'avoid'}`}>{recommendation.badge}</span>
                <h3>{recommendation.title}</h3>
                <p>{recommendation.text}</p>
                <div className="dc-rec-metrics">
                  <div><b className="dc-num">{score != null ? fa(score) : '—'}</b><span>امتیاز تطبیق</span></div>
                  <div><b className="dc-num">{gap != null ? pct(gap) : '—'}</b><span>اختلاف با ارزش</span></div>
                  <div><b className="dc-num">{monthly != null ? fa(monthly / 1_000_000, 1) : '—'}</b><span>میلیون / ماه</span></div>
                </div>
                <div className="dc-reasons">
                  <div className="dc-reason-list"><h4>چرا این گزینه؟</h4><ul>{(selectedCandidate?.reasons?.length ? selectedCandidate.reasons : [gap != null && gap < 0 ? 'قیمت درخواستی پایین‌تر از ارزش برآوردی است' : 'گزارش بازار و ارزش را با هم دیده‌ای', market?.kpis.changePct != null ? `بازار در آخرین ماه ${pct(market.kpis.changePct)} تغییر کرده` : 'داده‌ی بازار در حال تکمیل است', tco ? `هزینه‌ی ماهانه حدود ${fa(tco.monthly / 1_000_000, 1)} میلیون تومان است` : 'هزینه مالکیت قابل محاسبه است']).slice(0, 3).map((reason) => <li key={reason}>{reason}</li>)}</ul></div>
                  <div className="dc-reason-list"><h4>ریسک‌ها</h4><ul>{(selectedCandidate?.tradeoffs?.length ? selectedCandidate.tradeoffs : ['نمونه‌ی بازار محدود است', 'قیمت درخواستی را با ارزش مقایسه کن', 'وضعیت بدنه و سرویس را حضوری بررسی کن']).slice(0, 3).map((risk) => <li key={risk}>{risk}</li>)}</ul></div>
                </div>
                <div className="dc-final-cta">
                  {selected ? <Link className="btn btn-primary" href={`/listings/${selected.slug}`}>مشاهده آگهی</Link> : null}
                  <button type="button" className="btn btn-glass" onClick={() => scrollTo('market')}>مشاهده بازار</button>
                  <button type="button" className="btn btn-glass" onClick={() => window.print()}>چاپ گزارش</button>
                </div>
              </div>
              <div className="dc-decision-card dc-card">
                <div className="dc-chart-head" style={{ marginBottom: 0 }}><div><h3 className="dc-chart-title">ماتریس تصمیم</h3><p className="dc-chart-sub">مقایسه‌ی سه گزینه · امتیاز ۰–۱۰۰</p></div></div>
                {match?.candidates.length ? <DecisionMatrix candidates={match.candidates.slice(0, 3)} selectedKey={selectedCandidate?.key ?? null} /> : <Empty title="گزینه‌ای برای ماتریس نیست" text="ابتدا نیاز را به‌روزرسانی کن." />}
                <div className="dc-source">وزن‌ها: بودجه ۳۰٪ · ارزش ۳۰٪ · وضعیت ۲۰٪ · عرضه ۱۰٪ · اولویت ۱۰٪</div>
              </div>
            </div>
            <ChartCard title="گزینه‌های جایگزین" subtitle="اگر بودجه یا اولویتت تغییر کند">
              <div className="dc-candidate-grid" style={{ marginBottom: 0 }}>
                {(match?.candidates ?? []).filter((candidate) => candidate.sample.id !== selected?.id).slice(0, 3).map((candidate) => (
                  <CandidateCard key={candidate.key} candidate={candidate} active={false} onSelect={() => selectListing(candidate.sampleListing)} />
                ))}
                {!match?.candidates.length ? <Empty title="گزینه‌ی جایگزینی نیست" text="فیلترهای نیاز را بازتر کن." /> : null}
              </div>
            </ChartCard>
          </section>
        </main>

        {/* summary rail */}
        <aside className="dc-rail" aria-label="خلاصه تصمیم">
          <div className="dc-rail-card glass-strong">
            <h3>خلاصه تصمیم <span>به‌روزرسانی زنده</span></h3>
            {selected ? (
              <>
                <div className="dc-rail-car">
                  {selected.primaryImage ? <Image src={selected.primaryImage} alt="" width={44} height={32} /> : null}
                  <div><b>{selected.title.split('،')[0]}</b><span>{listingSubtitle(selected)}</span></div>
                </div>
                <div className="dc-rail-score">
                  {score != null ? <ScoreRing value={score} size={42} stroke={4} /> : <span className="dc-badge neutral">—</span>}
                  <div className="txt"><b>تطبیق با نیاز تو</b><span>{selectedCandidate?.confidence === 'low' ? 'نمونه‌ی محدود' : 'بر اساس معیارهای انتخابی'}</span></div>
                </div>
                <div className="dc-rail-rows">
                  <div className="dc-rail-row"><span>قیمت درخواستی</span><span className="dots" /><b className="dc-num">{compactToman(selected.priceToman, false)}</b></div>
                  <div className="dc-rail-row"><span>میانگین بازار</span><span className="dots" /><b className="dc-num">{market?.kpis.avgPrice != null ? compactToman(market.kpis.avgPrice, false) : '—'}</b></div>
                  <div className="dc-rail-row"><span>ارزش منصفانه</span><span className="dots" /><b className="dc-num">{fairValue != null ? compactToman(fairValue, false) : '—'}</b></div>
                  <div className="dc-rail-row"><span>اختلاف با ارزش</span><span className="dots" /><b className={`dc-num ${gap != null && gap <= 0 ? 'dc-up' : gap != null ? 'dc-down' : ''}`}>{gap != null ? pct(gap) : '—'}</b></div>
                  <div className="dc-rail-row"><span>هزینه ماهانه</span><span className="dots" /><b className="dc-num">{monthly != null ? `${fa(monthly / 1_000_000, 1)} میلیون` : '—'}</b></div>
                  <div className="dc-rail-row"><span>واردات تا پلاک</span><span className="dots" /><b className="dc-num">{importTotal != null ? compactToman(importTotal, false) : '—'}</b></div>
                </div>
                <div className="dc-rail-rec"><Info className="h-4 w-4" /><div><b>{recommendation.badge}</b><span>{recommendation.title}</span></div></div>
                <div className="dc-rail-cta">
                  <Link className="btn btn-primary" href={`/listings/${selected.slug}`}>مشاهده آگهی</Link>
                  <button type="button" className="btn btn-glass" onClick={() => scrollTo('market')}>مقایسه با بازار</button>
                </div>
              </>
            ) : <Empty title="خودرویی انتخاب نشده" text="از بازار یا تطبیق شروع کن." />}
            <div className="dc-rail-note">این گزارش مشاوره‌ی معاملاتی نیست؛ قیمت درخواستی، نمونه‌ی محدود و فرض‌های مدل را در نظر بگیر.</div>
          </div>
          <div className="dc-rail-card glass">
            <h3>منابع این گزارش <span>نسخه ۲</span></h3>
            <div className="dc-rail-rows" style={{ marginTop: '0.4rem' }}>
              <div className="dc-rail-row"><span>آگهی‌های فعال</span><span className="dots" /><b>{fa(meta.coverage.activeListings)} نمونه</b></div>
              <div className="dc-rail-row"><span>نرخ‌نامه گمرکی</span><span className="dots" /><b>{rateVersionLabel(meta.rates.import.version, meta.rates.import.effectiveFrom)}</b></div>
              <div className="dc-rail-row"><span>مدل هزینه</span><span className="dots" /><b>{rateVersionLabel(meta.rates.tco.version, meta.rates.tco.effectiveFrom)}</b></div>
              <div className="dc-rail-row"><span>آخرین به‌روزرسانی</span><span className="dots" /><b>{formatDateTime(market?.generatedAt)}</b></div>
            </div>
            <div className="dc-rail-note">هر عدد به منبع و نمونه‌ی خودش وصل است؛ نرخ‌ها قابل نسخه‌گذاری و بازبینی‌اند.</div>
          </div>
        </aside>
      </div>
    </div>
  );
}
