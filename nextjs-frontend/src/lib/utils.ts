import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export interface PriceFormatOptions {
  divisor?: number;
  unit?: string;
}

/** Only same-origin absolute paths are valid post-login destinations. */
export function safeRedirectPath(value: string | null | undefined, fallback = '/'): string {
  if (!value) return fallback;
  if (!value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return fallback;
  return value;
}

export function formatPrice(price: number | null, options: PriceFormatOptions = {}): string {
  if (price === null) return 'توافقی';
  const { divisor = 10, unit = 'تومان' } = options;
  const converted = Math.floor(price / divisor);
  return converted.toLocaleString('fa-IR') + ' ' + unit;
}

export function formatPriceWithUnit(price: number | null, priceType: string): string {
  if (priceType === 'free') return 'رایگان';
  if (price === null) return 'توافقی';
  return formatPrice(price);
}

export function formatDate(date: string | null | undefined): string {
  if (!date) return '-';
  const d = new Date(date);
  return d.toLocaleDateString('fa-IR', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

export function formatRelativeTime(date: string | null | undefined): string {
  if (!date) return '';
  const now = new Date();
  const d = new Date(date);
  const diff = now.getTime() - d.getTime();
  if (diff < 0) return 'همین حالا';
  const minutes = Math.floor(diff / 60000);
  const hours = Math.floor(diff / 3600000);
  const days = Math.floor(diff / 86400000);

  if (minutes < 1) return 'همین حالا';
  if (minutes < 60) return `${minutes} دقیقه پیش`;
  if (hours < 24) return `${hours} ساعت پیش`;
  if (days < 30) return `${days} روز پیش`;
  return formatDate(date);
}

export function toPersianNumber(str: string | number): string {
  const persianDigits = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
  return String(str).replace(/[0-9]/g, (d) => persianDigits[parseInt(d)]);
}

export function throttle<T extends (...args: never[]) => void>(
  fn: T,
  delay: number,
): (...args: Parameters<T>) => void {
  let lastCall = 0;
  return (...args: Parameters<T>) => {
    const now = Date.now();
    if (now - lastCall >= delay) {
      lastCall = now;
      fn(...args);
    }
  };
}
