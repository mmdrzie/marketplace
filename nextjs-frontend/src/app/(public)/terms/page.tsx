import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'قوانین و مقررات | Team Decision',
  description: 'شرایط استفاده از بازارگاه Team Decision',
};

export default function TermsPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-14">
      <div className="glass rounded-3xl border border-border-subtle p-8 md:p-10">
        <h1 className="text-2xl font-black text-foreground mb-2">قوانین و مقررات</h1>
        <p className="text-xs text-muted-foreground mb-8">آخرین به‌روزرسانی: آذر ۱۴۰۵ — این متن باید پیش از انتشار توسط مشاور حقوقی بازبینی شود.</p>

        <div className="space-y-6 text-sm leading-7 text-muted-foreground">
          <section>
            <h2 className="mb-2 text-base font-bold text-foreground">۱. استفاده از پلتفرم</h2>
            <p>با ثبت‌نام و استفاده از Team Decision، این قوانین را می‌پذیرید. استفاده از پلتفرم برای ثبت آگهی‌های واقعی، قانونی و مرتبط با خودرو و ماشین‌آلات مجاز است.</p>
          </section>
          <section>
            <h2 className="mb-2 text-base font-bold text-foreground">۲. مسئولیت آگهی</h2>
            <p>مسئولیت صحت اطلاعات، قیمت، مدارک و وضعیت فنی خودرو بر عهده آگهی‌دهنده است. Team Decision نقش واسطه اطلاعاتی دارد و در معامله طرف قرارداد نیست.</p>
          </section>
          <section>
            <h2 className="mb-2 text-base font-bold text-foreground">۳. محتوای ممنوع</h2>
            <p>ثبت آگهی جعلی، تکراری، توهین‌آمیز، خارج از موضوع یا دارای مدارک نادرست ممنوع است و منجر به حذف آگهی و محدودیت حساب می‌شود.</p>
          </section>
          <section>
            <h2 className="mb-2 text-base font-bold text-foreground">۴. پرداخت و اشتراک</h2>
            <p>خدمات ویژه و اشتراک‌ها تابع مبلغ و شرایط نمایش‌داده‌شده در صفحه پرداخت هستند. در صورت فعال نبودن درگاه، پرداخت آنلاین در دسترس نخواهد بود.</p>
          </section>
          <section>
            <h2 className="mb-2 text-base font-bold text-foreground">۵. تغییرات</h2>
            <p>ممکن است این قوانین برای بهبود سرویس به‌روزرسانی شود. ادامه استفاده پس از انتشار نسخه جدید به معنای پذیرش آن است.</p>
          </section>
        </div>

        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          <Link href="/privacy" className="btn btn-glass flex-1 py-3 text-sm">حریم خصوصی</Link>
          <Link href="/contact" className="btn btn-primary flex-1 py-3 text-sm">تماس با ما</Link>
        </div>
      </div>
    </div>
  );
}
