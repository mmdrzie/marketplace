import type { Metadata } from 'next';
import DecisionCenter from '@/components/decision/DecisionCenter';
import type { ApiResponse } from '@/types/api';
import type { DecisionMeta, MarketOverview } from '@/types/decision';
import './decision-center.css';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'اتاق تصمیم | نبض بازار، ارزش‌گذاری، تطبیق و واردات',
  description:
    'بازار، ارزش منصفانه خودرو، پیشنهاد بر اساس نیاز و هزینه واردات تا پلاک — یک گزارش یکپارچه برای تصمیم خرید، فروش و واردات.',
  alternates: { canonical: '/market-pulse' },
  openGraph: {
    title: 'اتاق تصمیم | تیم دیسیژن',
    description: 'از بازار تا تصمیم: تحلیل بازار، ارزش‌گذاری، تطبیق نیاز و ماشین‌حساب واردات در یک صفحه.',
    type: 'website',
    locale: 'fa_IR',
    siteName: 'Team Decision',
  },
};

const EMPTY_META: DecisionMeta = {
  generatedAt: new Date(0).toISOString(),
  categories: [],
  provinces: [],
  sampleListings: [],
  defaultListing: null,
  models: [],
  rates: {
    import: { version: '—', effectiveFrom: '—', source: '—' },
    tco: { version: '—', effectiveFrom: '—' },
  },
  coverage: { activeListings: 0, insufficient: true },
};

function serverApiBase(): string {
  return (
    process.env.API_INTERNAL_URL ||
    process.env.NEXT_PUBLIC_API_URL ||
    'http://127.0.0.1:4000'
  ).replace(/\/$/, '');
}

async function serverGet<T>(path: string, params?: Record<string, string | number | null | undefined>): Promise<T | null> {
  try {
    const url = new URL(`${serverApiBase()}/api/v1${path}`);
    Object.entries(params ?? {}).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, String(value));
    });
    const response = await fetch(url, { cache: 'no-store' });
    if (!response.ok) return null;
    const payload = (await response.json()) as ApiResponse<T>;
    return payload.data ?? null;
  } catch {
    return null;
  }
}

export default async function MarketPulsePage() {
  const meta = (await serverGet<DecisionMeta>('/decision/meta')) ?? EMPTY_META;
  const market =
    (await serverGet<MarketOverview>('/decision/market', {
      range: 12,
      category: meta.defaultListing?.rootCategorySlug,
    })) ?? undefined;

  return <DecisionCenter initialMeta={meta} initialMarket={market} />;
}
