# Session Summary

## Objective
- **Active task (current session):** بازطراحی مدرن صفحات auth بدون چیدمان اسپلیت — کاربر طرح اسپلیت پلن v7 (BrandPanel) را رد کرد («اسپلیت نذاری، طراحی مدرن بهتره») و خواستار رفع صفحه سفید دارکمود شد. **کامل شد**: تکستونه مرکزی + هدر یکدست `AuthHeader` + کارت `glass-strong` واحد در همه صفحات. Verifications: tsc ✓ eslint ✓ SSR 200 ✓.
- **این جلسه پس از redesign**: لوگو «TD Team Decision» و `AuthLiveStats` از صفحات auth حذف شدند؛ گرید خطی همه صفحات به **گرید نقطهای (dotted grid)** تبدیل شد.
- Maintained context: فاز صفر بکاند (نقشهای کسبوکار + profileStatus + stats) از جلسه قبل کامل؛ catalog + workshops کامل.

## Important Details
- **انحراف عمدی از پلن v7**: مدل اسپلیت (BrandPanel/AuthLayout قدیمی) با دستور جدید کاربر لغو شد — چیدمان تکستونه مرکزی جایگزین شد. پلن v7 دیگر مبنای طراحی نیست (فقط API/فلوها معتبرند).
- **توکنهای این دور** (`globals.css`): `--color-amber` (#b45309 لایت / #fcd34d دارک)، `--color-amber-bright` (#f0b35f لایت / **#f5b971** دارک)، `--color-vignette`، `--color-brand-panel` (#3d3024 لایت / #1c1510 دارک)، `--color-brand-panel-foreground` (#f5e3c5). دور قبل: `--duration-fast/base/slow/slower` → `--duration-150/250/400` (700ms حذف شد).
- **الگوی طراحی جدید**: لوگوی TD بالا + `max-w-md mx-auto` + `AuthHeader` (icon/title/subtitle) + کارت `glass-strong rounded-3xl p-6 sm:p-8 shadow-card border border-border-subtle` برای همه مراحل + پسزمینه محیطی در layout (هالههای blur کهربایی/primary + گرید نقطهای `radial-gradient(var(--color-border))` inline + کلاس `bg-noise`) + `AuthLiveStats` پایین + لینک بازگشت. دکمهها `w-full py-4 rounded-xl`.
- **گرید نقطهای (dotted grid)**: الگوی جدید همه صفحات — `radial-gradient(circle, var(--color-dot-grid) 1px, transparent 1px)` با `backgroundSize: 28px 28px`. توکن `--color-dot-grid`: لایت `#4a382a` / دارک `#b3b3b3`. یوتیلیتی `bg-grid-pattern` به نقطه تبدیل شد؛ ۳۰ فایل inline (داشبورد/عمومی) + not-found/error/dealers با اسکریپت جایگزین شدند. اوپسیتی صفحه اصلی: لایت 0.14 / دارک 0.09. Homepage: `src/app/(public)/page.tsx:166`.
- کامپوننتهای جدید: `src/components/auth/AuthHeader.tsx` (آیکون در کادر `bg-primary/10`)، `src/components/auth/AuthLiveStats.tsx` (۴ آمار زنده از `useBrandStats` + نقطه ping سبز + جداکننده خطچین + `toPersianNumber`). **حذف شد**: `AuthLiveStats.tsx` (طبق دستور کاربر) و لوگوی TD/اسم Team Decision از layout صفحات auth.
- `verify-email` از قبل با الگوی جدید هماهنگ بود (صفحه وضعیت تککارت — AuthHeader لازم ندارد).
- گیت تأیید (چون lint کل پروژه خطاهای قبلی دارد): `tsc --noEmit` + `npx eslint --max-warnings 0 "src/app/(auth)" src/components/auth src/components/ui src/components/upload/DocumentUploader.tsx` + SSR زنده (پس از **هر** ادیت جدید).
- فرانت در `nextjs-frontend/` است (ریشه tsconfig ندارد). سرور dev فرانت روی 3000 بالاست.
- ⚠️ **RHF 7.84**: `useWatch` بدون prop صریح `control` کرش میکند — همیشه `useWatch({ control, name })` (register + BusinessForm). React Compiler lint: `watch()` ممنوع.
- قراردادها: `POST /auth/business-profile` → `{ profileStatus, profile }`؛ `register-with-otp` → `{ token, user, profileStatus }`؛ `GET /stats/public`؛ `POST /upload/presigned` فقط تصویر؛ Google: `link_required` → `/link-account?t&email&redirect`.
- `npm run lint` در کل پروژه ۱۰۶ خطای **از قبل موجود** دارد (فایلهای auth صفر) — گیتها: tsc + eslint فایلهای auth + vitest + build.

## Work State
### Completed (this session — redesign v2 تکستونه)
- رفع صفحه سفید دارکمود: `BrandPanel` `bg-foreground` (کرم در دارک) → `bg-brand-panel`؛ `text-background/border-background` داخل پنل → `brand-panel-foreground`؛ `amber-300/400/500` و `black/25` → توکنها (tsc ✓ لینت ✓ SSR ✓).
- `AuthHeader` + `AuthLiveStats` ساخته شدند؛ `src/app/(auth)/layout.tsx` بازنویسی کامل: تکستونه + پسزمینه محیطی + AuthLiveStats + لینک بازگشت (حذف BrandPanel/ستونها).
- **مهاجرت همه صفحات به الگوی جدید** (AuthHeader + کارت glass-strong واحد):
  - `login` (هر دو حالت فرم/verify OTP)؛ `register` (role/method داخل کارت؛ فرم `space-y-5`؛ حذف کارت تکراری؛ Stepper بالای کارت)؛ `forgot-password`؛ `reset-password` (فرم + حالتهای invalid/done با کادر رنگی + آیکون lucide)؛ `google-complete` (verify در کارت + error mode با AuthHeader)؛ `link-account`؛ `business-profile`؛ `verify-phone` (هر دو استپ).
  - `verify-email` بدون تغییر (از قبل هماهنگ بود).
- **گیت نهایی این دور**: tsc ✓ (یک باگ براکت اضافی در verify-phone رفع شد)؛ eslint فایلهای auth ✓؛ SSR زنده همه صفحات 200 ✓؛ محتوای glass-strong + آمار زنده در HTML SSR تایید شد.
- **گرید نقطهای سراسری**: `bg-grid-pattern` → نقطه (28px)؛ ۳۰ فایل با الگوی inline `linear-gradient(currentColor 1px...)` 64px با اسکریپت به `radial-gradient(circle, var(--color-dot-grid) 1px, transparent 1px)` 28px تبدیل شدند؛ not-found/error → `bg-grid-pattern`؛ بنر dealers رنگ ثابت #1e293b نقطه شد. تایید: tsc ✓ + SSR 200 (خانه/داشبورد/لیستینگ/خبر/قیمت/کارگاه/مقایسه/قطعات/دانشنامه).
- دور قبل (پس از گزارش انطباق): DocumentUploader جنریک جدید (Progress+Retry+Delete+5MB+presigned) جایگزین ImageUploader در BusinessForm؛ بازطراحی verify-email/verify-phone (RHF+zod + OtpField + تایمر)؛ GoogleButton حالت error + تلاش مجدد؛ چیپهای register → `aria-pressed`؛ StatusCard → توکن amber.

### Active
- (none)

### Blocked
- **Google/SMTP credentials نداریم** — فلوی کامل گوگل (authorize → google-complete → link-account/business-profile) فقط با اعتبارنامه کاربر قابل تست E2E است؛ state machine و URLها آماده.

## Next Move
1. کاربر: اعتبارنامه Google (Redirect URI: `http://localhost:4000/api/v1/auth/google/callback`) + SMTP در `backend/.env` → ریاستارت → تست مرورگر: گوگل (کاربر جدید / link_required / verify)، ثبتنام ۳ مرحلهای کسبوکار، فرم پروفایل کسبوکار + StatusCard، ورود قفلشده EMAIL_NOT_VERIFIED.
2. تست دستی فرمها (validation فارسی، OTP paste، PasswordField toggle، AuthLiveStats در لایت/دارک، چیدمان موبایل).
3. اختیاری: فیکس خطاهای lint از قبل موجود کل پروژه (۱۰۶ مورد، خارج از scope auth)؛ بهروزرسانی `docs/auth-redesign-plan.md` با طرح جدید تکستونه (حذف مرجع BrandPanel).

## Relevant Files
- **الگوی جدید**: `src/app/(auth)/layout.tsx`، `src/components/auth/AuthHeader.tsx` + `AuthLiveStats.tsx`، `src/app/globals.css` (توکنهای amber/brand-panel/vignette + durations)
- صفحات مهاجرتکرده: `src/app/(auth)/login`، `register`، `forgot-password`، `reset-password`، `google-complete`، `link-account`، `business-profile`، `verify-phone`، `verify-email`
- دور قبل: `src/components/auth/BrandPanel.tsx` (دارکمود فیکس)، `src/components/upload/DocumentUploader.tsx`، `src/components/auth/GoogleButton.tsx`، `src/hooks/useBrandPanel.ts` + `useAuth.ts`، `src/types/user.ts`
- بکاند (مرجع قراردادها): `backend/src/routes/auth.ts`، `domain/services/auth.ts` + `businessProfileService.ts`، `validation/auth.ts`، `shared/auth.ts`، `routes/stats.ts`، `routes/uploads.ts`
- مستندات: `docs/auth-redesign-plan.md` (v7 — فقط فلوها معتبر)، `docs/architecture/AUTH_API.md` + `AUTH_STATE_MACHINE.md` + `AUTH_ARCHITECTURE.md` + `docs/adr/ADR-013-auth-system.md`
- E2E: `Temp\opencode\e2e-business.ps1` (بکاند)، لاگ فرانت `Temp\opencode\frontend-out.log`

## Design Upgrade Session (جلسه ممیزی طراحی)
- **Objective:** ممیزی فرانت و پیشنهاد بازطراحی مدرن. **هیچ فایل `src/` تغییر نکرد**؛ خروجی فقط سند + پروتوتایپ است.
- **Deliverables:** `docs/design/FRONTEND_DESIGN_AUDIT.md` (ممیزی)، `docs/design/DESIGN_V2_PROPOSAL.md` (پیشنهاد + نقشه راه)، پروتوتایپ `docs/design/prototype/index.html` (+ فونت لوکال در `fonts/`)، اسکرین‌شات‌ها در `docs/design/screenshots/`.
- **جهت پیشنهادی:** «برگه مشخصات» — کاغذ/مرکب + نارنجی ایمنی `#B7410E`، ردیف‌های نقطه‌چین مشخصات، هدر لوگودار + جستجو، حذف dock/particles/cursor، کارت آگهی با قیمت درشت.
- **یافته‌های کلیدی:** hydration در `SearchBar` (`/search`)؛ منوی موبایل دوبل در `(public)/layout.tsx:70`؛ کنتراست muted/card ۴٫۳۲ و amber ۳٫۹۹؛ ۳۱۷ متن ۱۰–۱۱px؛ ۷۲ `tracking-tighter`؛ ۱۷۷ فایل glass؛ ۱۰۴ هاله blur؛ گرادیان `destructive` در pricing.
- **سرورها:** فرانت روی `:3000` و بک‌اند روی `:4000` در این جلسه اجرا شدند؛ پایگاه‌داده **هیچ آگهی فعالی ندارد** (`total: 0`).
- **پروتوتایپ:** `node Temp/design-audit/serve.mjs` → `:5055`؛ اسکرین‌شات با `node Temp/design-audit/shot-proto.mjs` (نیازمند دسترسی کامل).
- **Next:** تأیید کاربر برای اجرای فاز ۰ (توکن‌ها + هدر + حذف افکت‌ها) یا پرش به فاز ۱.

## Demo Listings (آگهی‌های نمونه — درخواست کاربر)
- **هدف:** نمایش ۶ آگهی فعال واقعی در «جدیدترین آگهی‌ها» و صفحه جزئیات، بدون تغییر بخش‌های دیگر.
- **داده:** ۶ ردیف `status='published'` با اسلاگ `demo-*`، مالک `dealer@marketplace.com`، ۲ تصویر و ۴+ ویژگی برای هر آگهی. قیمت‌ها در **ریال** ذخیره شده‌اند (UI تقسیم بر ۱۰ و تومان نمایش می‌دهد).
- **تصاویر:** `nextjs-frontend/public/demo/*.jpg` (۱۲ فایل ۱۲۰۰×۹۰۰، جای‌نگهدار طرح خطی + برچسب DEMO).
- **اسکریپت:** `backend/scripts/seed-demo-listings.mjs` — اجرا برای ساخت/بازسازی، `--remove` برای حذف کامل.
- **دو فیکس حداقلی لازم برای قابل‌استفاده‌بودن دمو:** `listings/[slug]/page.tsx` → `formatPrice` ورودی string (bigint) + تقسیم بر ۱۰ هم‌راستا با کارت؛ `useFavorites` → `enabled: isAuthenticated` تا مهمان ۴۰۱ و توست خطا نگیرد.
- **تأیید:** `tsc --noEmit` ✓، eslint دو فایل ✓، هر ۶ صفحه جزئیات ۲۰۰ ✓، SSR/کلاینت خانه ۶ کارت ✓.
- **نکته باقی‌مانده:** SSR صفحه اصلی داده نمی‌گیرد (localhost/IPv6 در Node) و لیست‌ها سمت کلاینت می‌آیند — باگ قبلی، خارج از scope.

## Home Carousel (بازطراحی بخش «جدیدترین آگهی‌ها»)
- **کامپوننت جدید:** `src/components/listing/ListingCarousel.tsx` — ۴ کارت دسکتاپ / ۳ لپ‌تاپ کوچک / ۲ تبلت / ۱ موبایل؛ اسلاید خودکار ۴۲۰۰ms؛ حلقه بی‌پایان با کلون + snap بی‌صدا؛ توقف روی هاور/فوکوس/لمس (۸ ثانیه)/تب مخفی/خارج از دید (IntersectionObserver)؛ احترام کامل به `prefers-reduced-motion`.
- **کنترل‌ها:** فقط فلش قبلی/بعدی + نوار پیشرفت زمان‌دار + نقطه‌ها (≥sm)؛ دکمه توقف/ادامه و شمارنده «۰۱ / ۰۶» به درخواست کاربر حذف شدند. در موبایل کنترل‌ها بالای کارت و در دسکتاپ زیر آن قرار می‌گیرند.
- **تعامل:** سوایپ افقی لمسی (RTL: کشیدن به راست = بعدی، به چپ = قبلی)، کلیدهای ←/→، پیوند کارت‌ها دست‌نخورده.
- **HomeClient:** `ListingGrid` در این بخش با `ListingCarousel` جایگزین شد؛ `GlassPanel` از این بخش حذف و کارت‌ها روی پس‌زمینه صفحه با ماسک محو لبه‌ها نمایش داده می‌شوند.
- **ListingCard:** پراپ اختیاری `enableViewTransition` تا کارت‌های کلون نام `view-transition` تکراری نگیرند.
- **globals.css:** کیفریم/یوتیلیتی `animate-carousel-progress`.
- **تأیید:** `tsc` ✓ `eslint` ✓؛ حلقه ۰→۵→کلون→۰ و prev از ۰ تست شد؛ reduced-motion بدون اسلاید خودکار؛ اسکرین‌شات‌ها: `docs/design/screenshots/home-carousel-*.png`.

## AI Orb Button — روی سایت (final)
- **دسکتاپ (Windows):** `AiOrbButton` در `app/(public)/page.tsx`؛ لینک `fixed` پایین-چپ با اندازهٔ **۱۰۴px** (bottom 80px، بالاتر از dev indicator نکست)، بدون بک‌گراند، فقط در صفحهٔ اصلی؛ hover/active scale و focus-visible.
- **موبایل:** orb از صفحه حذف شد و به **وسط `MobileIslandNav`** رفت و **هم‌اندازهٔ بقیهٔ دکمه‌های نوار** شد (۵۲px؛ ۴۶px زیر ۳۸۰ و ۴۲px زیر ۳۴۰ — دقیقاً برابر `.floating-nav__icon`). ترتیب: خانه، جستجو، **orb**، سریع، پروفایل؛ در ۳۹۰/۳۶۰/۳۲۰ center دقیق و بدون overflow. برچسب «دستیار»، بدون بک‌گراند، لینک به `/ai`، و در خود `/ai` مخفی می‌شود (جلوگیری از self-link و WebGL دوم). اسکرول‌هینت موبایلِ هیرو `hidden md:block` شد تا با orb وسط تلاقی نکند.
- **معماری orb:** `OrbCanvas` مشترک (فقط idle) ساخته شد و هم دکمهٔ دسکتاپ و هم ناور موبایل از آن استفاده می‌کنند. `useMediaQuery` (useSyncExternalStore) تضمین می‌کند در هر viewport فقط یک نمونهٔ WebGL mount شود: دسکتاپ fixed، موبایل ناور. همان `OrbEngine` اصلی بدون تغییر؛ audio/drag/tap/typing/state وصل نیست؛ `uDark` از تم و `prefers-reduced-motion` فعال.
- **CSS:** در `globals.css` کلاس‌های `.floating-nav__orb` (۵۲px، هم‌اندازهٔ آیکن‌ها)، `.floating-nav--auth` (فاصلهٔ ۷px برای ۶ آیتم در حالت لاگین) و breakpointهای ۳۸۰/۳۴۰ اضافه شد. در حالت لاگین، FAB «ثبت آگهی» هم در نوار می‌ماند؛ اگر لازم است orb تنها وسط باشد، FAB باید جابه‌جا/حذف شود.
- **دست‌نزدن به منبع:** `lib/orb/*`، `NeuralCore*` و `/ai/page.tsx` بدون تغییر. `tsc --noEmit` ✓ و `eslint --max-warnings 0` روی فایل‌های تغییر‌یافته ✓؛ کلیک دسکتاپ و orb وسط موبایل هر دو به `/ai` رفتند؛ ناور در `/ai` بدون orb مرکزی است.
- **Screenshots:** `docs/design/screenshots/home-ai-orb-light.png`، `-dark.png`، `-mobile-light.png`، `-mobile-dark.png`، `-mobile-nav-light.png`، `-mobile-nav-dark.png`، `-closeup-light.png`، `-closeup-dark.png` (dev indicator برای اسکرین‌شات مخفی شد).
- **Prototype مستقل:** `docs/design/prototype/ai-orb-button.html` به‌عنوان مرجع شکل باقی مانده؛ دلیورابل اصلی همان کامپوننت سایت است.
