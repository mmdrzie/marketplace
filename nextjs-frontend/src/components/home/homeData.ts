import { useQuery } from '@tanstack/react-query';
import { apiGet } from '@/lib/api';
import { queryKeys } from '@/lib/queryKeys';
import { ICON_PATHS } from '@/lib/icons';

export { QUICK_LINKS } from '@/config/nav';

export interface PublicStats {
  activeListings: number;
  totalUsers: number;
  totalProvinces: number;
  approvedDealers: number;
}

/** Shape returned by GET /stats/public. */
export interface PublicStatsResponse {
  generatedAt: string;
  cacheFor: number;
  counters: PublicStats & { activeUsers: number };
  latest: Record<string, unknown>;
}

export function toPublicStats(response: PublicStatsResponse | undefined): PublicStats {
  return {
    activeListings: response?.counters?.activeListings ?? 0,
    totalUsers: response?.counters?.totalUsers ?? 0,
    totalProvinces: response?.counters?.totalProvinces ?? 0,
    approvedDealers: response?.counters?.approvedDealers ?? 0,
  };
}

export function usePublicStats() {
  return useQuery<PublicStats>({
    queryKey: queryKeys.stats,
    queryFn: async () => toPublicStats(await apiGet<PublicStatsResponse>('/stats/public')),
  });
}

export const FEATURES = [
  { icon: ICON_PATHS.shield, title: 'تضمین اصالت آگهی', desc: 'تمام آگهی‌ها پیش از انتشار توسط کارشناسان ما بررسی می‌شوند تا معامله‌ای امن داشته باشید.', size: 'md:col-span-2' },
  { icon: ICON_PATHS.search, title: 'موتور جستجوی هوشمند', desc: 'فیلترهای پیشرفته برای دسترسی سریع به دقیق‌ترین نتایج.', size: 'md:col-span-1' },
  { icon: ICON_PATHS.bolt, title: 'ارتباط مستقیم و امن', desc: 'سیستم پیام‌رسان داخلی برای مذاکره بدون نیاز به اشتراک شماره تماس.', size: 'md:col-span-1' },
  { icon: ICON_PATHS.chart, title: 'نمایش ویژه (VIP)', desc: 'با ارتقا آگهی، در صدر نتایج جستجو قرار بگیرید و سرعت فروش خود را چند برابر کنید.', size: 'md:col-span-2' },
];

export const STEPS = [
  { icon: ICON_PATHS.user, title: 'ثبت‌نام سریع', desc: 'در کمتر از یک دقیقه حساب کاربری خود را بسازید و وارد بازار شوید.' },
  { icon: ICON_PATHS.camera, title: 'ثبت آگهی حرفه‌ای', desc: 'تصاویر و مشخصات فنی را وارد کنید؛ کارشناسان ما آگهی را تأیید می‌کنند.' },
  { icon: ICON_PATHS.message, title: 'معامله امن', desc: 'با خریداران واقعی از طریق پیام‌رسان داخلی مذاکره و معامله کنید.' },
];
