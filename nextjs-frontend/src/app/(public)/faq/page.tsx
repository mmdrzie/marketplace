import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'سؤالات متداول | Team Decision',
  description: 'پاسخ سؤالات رایج درباره ثبت آگهی، تأیید حساب و پرداخت',
};

const FAQ = [
  {
    q: 'چطور آگهی ثبت کنم؟',
    a: 'پس از ثبت‌نام و تأیید شماره موبایل، از داشبورد «ثبت آگهی» را انتخاب کنید. مشخصات، تصاویر و قیمت را وارد کنید؛ آگهی پس از بررسی کارشناسان منتشر می‌شود.',
  },
  {
    q: 'چرا آگهی من منتشر نشده است؟',
    a: 'آگهی‌های جدید ابتدا در وضعیت «در انتظار تأیید» قرار می‌گیرند. پس از بررسی، در صورت تطابق با قوانین منتشر می‌شوند. می‌توانید وضعیت را در «آگهی‌های من» ببینید.',
  },
  {
    q: 'برای ارسال پیام یا ثبت آگهی چه چیزی لازم است؟',
    a: 'تأیید شماره موبایل برای ثبت آگهی و شروع گفتگو الزامی است. تأیید ایمیل برای بازیابی رمز عبور و امنیت حساب توصیه می‌شود.',
  },
  {
    q: 'پرداخت اشتراک یا ویژه کردن آگهی چگونه است؟',
    a: 'پس از انتخاب طرح، به درگاه پرداخت منتقل می‌شوید. تا زمانی که درگاه پرداخت در محیط شما فعال نشده باشد، ممکن است پرداخت آنلاین در دسترس نباشد.',
  },
  {
    q: 'چطور با پشتیبانی تماس بگیرم؟',
    a: 'از صفحه «تماس با ما» یا ایمیل info@teamdecision.ir استفاده کنید.',
  },
];

export default function FaqPage() {
  return (
    <div className="mx-auto max-w-2xl px-4 py-14">
      <div className="glass rounded-3xl border border-border-subtle p-8">
        <h1 className="text-2xl font-black text-foreground mb-2">سؤالات متداول</h1>
        <p className="text-sm text-muted-foreground mb-8">پاسخ کوتاه به رایج‌ترین سؤالات کاربران</p>

        <div className="space-y-3">
          {FAQ.map((item) => (
            <details key={item.q} className="group rounded-2xl border border-border-subtle bg-surface-2/30 px-5 py-4">
              <summary className="cursor-pointer list-none text-sm font-bold text-foreground marker:hidden">
                {item.q}
              </summary>
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{item.a}</p>
            </details>
          ))}
        </div>

        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          <Link href="/contact" className="btn btn-primary flex-1 py-3 text-sm">تماس با پشتیبانی</Link>
          <Link href="/" className="btn btn-glass flex-1 py-3 text-sm">بازگشت به صفحه اصلی</Link>
        </div>
      </div>
    </div>
  );
}
