import { ICON_PATHS } from '@/lib/icons';

export interface QuickLink {
  href: string;
  label: string;
  icon: string;
  keywords: string;
  category: 'browse' | 'tools' | 'account';
}

export const QUICK_LINKS: QuickLink[] = [
  { href: '/ai', label: 'دستیار هوشمند', icon: ICON_PATHS.star, keywords: 'دستیار هوشمند ai assistant جستجو', category: 'tools' },
  { href: '/search', label: 'جستجوی پیشرفته', icon: ICON_PATHS.search, keywords: 'جستجو search فیلتر', category: 'browse' },
  { href: '/articles', label: 'اخبار و دانش', icon: ICON_PATHS.doc, keywords: 'news دانشنامه اخبار دانش مقاله', category: 'browse' },
  { href: '/market-pulse', label: 'اتاق تصمیم', icon: ICON_PATHS.chart, keywords: 'نبض بازار قیمت ارزش‌گذاری تطبیق واردات تصمیم pulse', category: 'tools' },
  { href: '/imported', label: 'خودروهای وارداتی', icon: ICON_PATHS.truck, keywords: 'وارداتی خارجی imported customs', category: 'browse' },
  { href: '/parts', label: 'قطعات یدکی', icon: ICON_PATHS.parts, keywords: 'قطعات یدکی ادوات parts', category: 'browse' },
  { href: '/insurance', label: 'بیمه', icon: ICON_PATHS.shield, keywords: 'بیمه ایران آسیا شخص ثالث بدنه insurance', category: 'browse' },
  { href: '/car-vs-car', label: 'مقایسه فنی', icon: ICON_PATHS.compare, keywords: 'مقایسه فنی خودرو', category: 'tools' },
  { href: '/compare', label: 'مقایسه آگهی\u200cها', icon: ICON_PATHS.grid, keywords: 'مقایسه آگهی', category: 'tools' },
  { href: '/dashboard/listings/new', label: 'ثبت آگهی', icon: ICON_PATHS.plus, keywords: 'ثبت آگهی فروش', category: 'account' },
];
