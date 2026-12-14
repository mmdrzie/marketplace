import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'تماس با ما | Team Decision',
  description: 'راه‌های ارتباط با تیم پشتیبانی Team Decision',
};

export default function ContactPage() {
  return (
    <div className="mx-auto max-w-2xl px-4 py-14">
      <div className="glass rounded-3xl border border-border-subtle p-8">
        <h1 className="text-2xl font-black text-foreground mb-2">تماس با ما</h1>
        <p className="text-sm text-muted-foreground leading-relaxed mb-8">
          برای سؤال درباره ثبت آگهی، تأیید حساب، پرداخت یا همکاری با ما از راه‌های زیر در ارتباط باشید.
        </p>

        <div className="space-y-4">
          <a
            href="mailto:info@teamdecision.ir"
            className="flex items-center justify-between rounded-2xl border border-border-subtle bg-surface-2/40 px-5 py-4 text-sm hover:border-primary/30 transition-colors"
          >
            <span className="font-medium text-foreground">ایمیل پشتیبانی</span>
            <span dir="ltr" className="text-primary">info@teamdecision.ir</span>
          </a>
          <div className="flex items-center justify-between rounded-2xl border border-border-subtle bg-surface-2/40 px-5 py-4 text-sm">
            <span className="font-medium text-foreground">ساعات پاسخ‌گویی</span>
            <span className="text-muted-foreground">شنبه تا پنجشنبه، ۹ تا ۱۸</span>
          </div>
        </div>

        <p className="mt-8 text-xs text-muted-foreground leading-relaxed">
          برای پاسخ سریع‌تر، ایمیل خود را با موضوع مشخص (مثلاً «تأیید آگهی» یا «پرداخت») ارسال کنید.
        </p>

        <Link href="/" className="btn btn-glass mt-8 w-full py-3 text-sm">
          بازگشت به صفحه اصلی
        </Link>
      </div>
    </div>
  );
}
