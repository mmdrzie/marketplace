import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'حریم خصوصی | Team Decision',
  description: 'نحوه جمع‌آوری و استفاده از داده‌های کاربران در Team Decision',
};

export default function PrivacyPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-14">
      <div className="glass rounded-3xl border border-border-subtle p-8 md:p-10">
        <h1 className="text-2xl font-black text-foreground mb-2">حریم خصوصی</h1>
        <p className="text-xs text-muted-foreground mb-8">آخرین به‌روزرسانی: آذر ۱۴۰۵ — این متن باید پیش از انتشار توسط مشاور حقوقی بازبینی شود.</p>

        <div className="space-y-6 text-sm leading-7 text-muted-foreground">
          <section>
            <h2 className="mb-2 text-base font-bold text-foreground">۱. داده‌هایی که جمع‌آوری می‌کنیم</h2>
            <p>ایمیل، شماره موبایل، نام، شهر، تصاویر و اطلاعات آگهی، پیام‌های داخلی و اطلاعات فنی لازم برای امنیت حساب.</p>
          </section>
          <section>
            <h2 className="mb-2 text-base font-bold text-foreground">۲. استفاده از داده‌ها</h2>
            <p>برای ارائه سرویس، احراز هویت، تأیید آگهی، پشتیبانی، جلوگیری از تقلب و بهبود تجربه کاربری. شماره تماس شما فقط در چارچوب انتخاب خودتان نمایش داده می‌شود.</p>
          </section>
          <section>
            <h2 className="mb-2 text-base font-bold text-foreground">۳. اشتراک‌گذاری</h2>
            <p>داده‌ها بدون رضایت شما در اختیار اشخاص ثالث قرار نمی‌گیرد، مگر برای ارائه زیرساخت (میزبانی، ذخیره‌سازی، پیامک/ایمیل) یا الزام قانونی.</p>
          </section>
          <section>
            <h2 className="mb-2 text-base font-bold text-foreground">۴. امنیت</h2>
            <p>رمز عبور به‌صورت هش‌شده ذخیره می‌شود و نشست‌ها با توکن و کوکی امن مدیریت می‌شوند. با این حال هیچ سرویس آنلاینی امنیت مطلق را تضمین نمی‌کند.</p>
          </section>
          <section>
            <h2 className="mb-2 text-base font-bold text-foreground">۵. حقوق شما</h2>
            <p>می‌توانید اطلاعات حساب خود را ویرایش کنید یا برای حذف حساب و داده‌های مرتبط از طریق صفحه تماس درخواست دهید.</p>
          </section>
        </div>

        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          <Link href="/terms" className="btn btn-glass flex-1 py-3 text-sm">قوانین و مقررات</Link>
          <Link href="/contact" className="btn btn-primary flex-1 py-3 text-sm">تماس با ما</Link>
        </div>
      </div>
    </div>
  );
}
