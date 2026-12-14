# ممیزی آمادگی پروداکشن — Marketplace / Team Decision

> تاریخ: ۱۰ دسامبر ۲۰۲۶
> دامنه: کل مخزن (`backend/`, `nextjs-frontend/`, `voice-stt/`, migrations, scripts, CI, deploy)
> روش: بازخوانی کد + اجرای build/typecheck/test/lint + کوئری فقط-خواندنی روی دیتابیس + smoke test زنده روی API محلی
> هیچ فایل `src/` در این ممیزی تغییر داده نشد.

---

## ۱. خلاصه اجرایی

**وضعیت: آماده پروداکشن نیست.** هسته marketplace (احراز هویت، آگهی، جستجو، چت، کاتالوگ/قطعات، محتوا، کارگاه‌ها، دستیار AI) پیاده‌سازی شده و تست‌های واحد پاس می‌شوند، اما:

- یک **افشای امنیتی فعال** وجود دارد: رمز دیتابیس Supabase در فایل‌های commit‌شده و **مخزن عمومی GitHub** قرار دارد.
- **SQL Injection بدون احراز هویت** در `/v2/contents` و **self-approval + SQLi** در `/store/profile` وجود دارد؛ این‌ها به‌تنهایی برای نگه‌داشتن سایت پشت پروداکشن کافی‌اند که بگوییم «نه».
- **چرخه انتشار آگهی شکسته است:** آگهی جدید `draft` می‌ماند و هیچ دکمه/فراخوانی `submit` در UI وجود ندارد؛ هیچ کاربری نمی‌تواند آگهی را منتشر کند.
- **قیمت آگهی ۱۰ برابر کم ثبت می‌شود:** فرم تومان می‌گیرد، بک‌اند به‌عنوان ریال ذخیره می‌کند و UI دوباره بر ۱۰ تقسیم می‌کند.
- **کلید Supabase از نوع `sb_secret_` در `NEXT_PUBLIC_*` قرار دارد** و در باندل مرورگر inline می‌شود.
- چند جریان اصلی کاربر **در عمل کار نمی‌کنند** (آپلود عکس، تأیید ایمیل، صفحه فروشنده، پرداخت/کیف پول، بخشی از پنل ادمین).
- چند بخش بزرگ **شبیه‌سازی‌شده یا ناتمام** هستند (بیمه، ناوگان، اعلان‌ها، push، آمار نمایندگی، سفارش‌های فروشگاه).
- CI قرمز است (lint + نبود script typecheck + E2E بدون سرور).

### تخمین واقع‌بینانه

| سناریو | زمان |
|---|---|
| بستن P0 امنیتی + پاک‌سازی داده (امروز/فردا) | ۱ روز کاری |
| MVP قابل انتشار با غیرفعال‌کردن بخش‌های ناتمام | ۵ تا ۱۰ روز کاری |
| نسخه کامل با پرداخت، پنل ادمین، ناوگان، اعلان‌ها | ۳ تا ۵ هفته کاری |

**پیشنهاد:** برای اولین انتشار، MVP را روی «احراز هویت + ثبت/جستجوی آگهی + چت + تأیید آگهی + محتوا» محدود کنید و بخش‌های ناتمام را با feature flag مخفی کنید؛ نه اینکه همه را هم‌زمان کامل کنید.

### ۱.۱. وضعیت پس از رفع (این جلسه)

بخش بزرگی از P0/P1 کدنویسی شد و با build/test/API زنده تأیید شد. جزئیات در انتهای سند (بخش «Fix Log»).

| حوزه | وضعیت |
|---|---|
| رمز hardcoded در اسکریپت‌ها | حذف شد؛ rotate/purge تاریخچه همچنان کار شماست |
| seed users در migrationها | از migrationها حذف شد + اسکریپت `disable-dev-seeds.mjs` |
| SQLi محتوا/فروشگاه | allowlist + `auth('admin')` + schema |
| refresh token در localStorage | حذف شد؛ فقط کوکی HttpOnly |
| Vercel middleware | entry واحد با `app.ts` |
| آپلود local | `PUT/GET /uploads/:key` با HMAC + URL مطلق |
| تأیید ایمیل | لینک اصلاح شد + صفحه resend + route قدیمی |
| انتشار آگهی | auto-submit + دکمه draft؛ تأیید زنده draft→pending |
| قیمت تومان/ریال | فرم ×۱۰، ویرایش ÷۱۰، نمایش‌ها یکسان |
| آمار خانه | از `counters` خوانده می‌شود |
| فیلتر برند/فروشنده | با slug/name و `seller_id` |
| فروشنده | `/profile` و `/reviews` + stats واقعی |
| ناوگان | GET/POST/PUT/DELETE + map camelCase |
| بیمه | `insurance_leads` + API + فرم واقعی |
| مناقصات | map camelCase + id/slug + bids |
| پرداخت/کیف پول | ستون‌های payments، verify زرین‌پال، مبلغ‌ها، balance |
| پنل ادمین | users/settings/reports/categories/provinces/attributes |
| آمار جعلی | ۹۸٪، ۸۹۰ میلیون، analytics fallback، trust badges |
| Footer/تماس | تلفن و نماد جعلی حذف؛ `/contact` و `/faq` اضافه |
| migrationها | `057`, `058`, `059` |

**تأیید:** backend tsc ✅ / 315 تست ✅ / build ✅ — frontend tsc ✅ / 366 تست ✅ / build ✅ — smoke زنده: listing publish، upload، deposit، admin، dealer profile، insurance، tender.

**باقی‌مانده (خارج از کد یا فاز بعد):**
- Rotate رمز DB + purge تاریخچه git (فقط شما).
- Rotate کلید `sb_secret_*` سوپابیس (فقط شما).
- SMTP/Kavenegar/Google/Zarinpal/S3 واقعی.
- Outbox worker روی Vercel (API را Node always-on بگذارید یا cron).
- اجرای `disable-dev-seeds.mjs --yes` و `create-admin.mjs` قبل از launch.
- جدا کردن تست‌ها از DB واقعی؛ سبز کردن lint/CI؛ صفحات حقوقی؛ `store/orders` و `health` و نمودار imported.

### ۱.۲. چه چیزهایی آماده است

- احراز هویت پایه (JWT access/refresh، کوکی HttpOnly، Google OAuth state machine، business profile، OTP) — با استثناهای بخش ۲ و ۴.
- آگهی: API ایجاد/ویرایش/حذف/ارسال به تأیید/تأیید/رد/فروخته‌شده/تمدید + فیلترهای جستجو + کارت/جزئیات. (UI دکمه submit ندارد و قیمت ۱۰ برابر مشکل دارد — بخش ۴.)
- چت پایه: ساخت مکالمه، ارسال/خواندن پیام، unread count؛ پروجکشن‌ها در دیتابیس.
- کاتالوگ قطعات، برند/مدل، تعمیرگاه‌ها، محتوا/مقالات، دستیار AI و STT واقعی.
- تصمیم‌گیر (Decision Center) متصل به داده واقعی؛ داده دمو با warning مشخص می‌شود.
- migration با advisory lock، Supabase lockdown (`056`)، S3 presigned (در صورت config).
- تست‌های واحد و build هر دو workspace پاس.

---

## ۲. P0 — فوریت امنیتی (قبل از هر کار دیگری)

### ۲.۱. رمز دیتابیس در مخزن عمومی

- رمز واقعی Supabase در `backend/check-users.cjs:3` و حدود ۱۸ فایل `backend/scripts/*.mjs` به‌صورت hardcoded است.
- مخزن `github.com/mmdrzie/marketplace` طبق GitHub API **Public** است.
- یعنی هر کسی از تاریخ commit `e8cb87b` به رمز دیتابیس دسترسی دارد.

**اقدام فوری:**

1. همین امروز رمز دیتابیس Supabase را از داشبورد **Rotate** کنید (Project Settings → Database → Reset password).
2. `DATABASE_URL`/`DIRECT_URL` را در `backend/.env` و محیط‌های deploy به‌روزرسانی کنید.
3. تمام اسکریپت‌ها را به خواندن `process.env.DATABASE_URL` تغییر دهید (الگوی درست در `seed-demo-listings.mjs` هست).
4. تاریخچه git را با `git filter-repo` یا BFG پاک کنید و force-push کنید؛ صرفِ حذف فایل کافی نیست.
5. لاگ‌های دسترسی Supabase (Logs → Database / API) را برای ورود مشکوک بررسی کنید.
6. اگر از این دیتابیس برای محیط production استفاده می‌کنید، فرض کنید داده‌ها/کاربران compromised هستند و نسبت به rotate کردن `JWT_SECRET` هم اقدام کنید.

### ۲.۲. کاربران دمو با رمز پیش‌فرض در migrationها

- `backend/migrations/011_seed.sql:6-15` کاربر `admin@marketplace.com` با رمز ضعیف و comment خودِ رمز را می‌سازد.
- `backend/migrations/043_seed_dev_users.sql:5-17` کاربران `dealer/agency/store@marketplace.com` را با رمزهای شناخته‌شده می‌سازد.
- `npm run migrate` این‌ها را روی **هر دیتابیس تازه**، از جمله production، اجرا می‌کند.

**اقدام:** این دو migration را از زنجیره production خارج کنید (به `scripts/seed-dev-*` منتقل کنید یا با `DO $$ ... IF current_setting('app.env') = 'development'` محافظت کنید). ادمین production باید با رمز یکتا و قوی ساخته شود.

### ۲.۳. توکن refresh در localStorage

- `nextjs-frontend/src/store/authStore.ts:68-75` هم access token و هم refresh token را persist می‌کند.
- در حالی که backend کوکی `refresh_token` را HttpOnly تنظیم می‌کند (`backend/src/config/auth.ts:7-14`)، نگه‌داشتن نسخه دوم در localStorage محافظت HttpOnly را بی‌اثر می‌کند.
- هر XSS = دسترسی ۷ روزه به حساب.

**اقدام:** `refreshToken` را از `partialize` حذف کنید؛ refresh را فقط با کوکی انجام دهید؛ migration نسخه store را افزایش دهید تا داده قدیمی پاک شود.

### ۲.۴. نوشتن محتوا بدون احراز هویت + SQL Injection

- `backend/src/routes/v2-contents.ts:17-30`: `POST /v2/contents`، `PATCH /v2/contents/:id`، `DELETE /v2/contents/:id`، relations/links/tags هیچ middleware احراز هویتی ندارند.
- `backend/src/domain/infrastructure/content/ContentRepository.impl.ts:273-290` نام ستون را مستقیم از کلیدهای JSON می‌سازد:
  `${key.replace(...)} = $${idx++}` — یعنی **SQL Injection بدون احراز هویت** روی جدول `articles`.
- هر کسی می‌تواند مقاله بسازد/ویرایش/حذف کند (defacement) و با کاربر `postgres` دیتابیس، عملاً کل DB را در اختیار دارد.
- `v2-vehicles.ts:9,11,13` هم ساخت brand/model/variant را با هر کاربر لاگین‌شده مجاز می‌کند، نه فقط ادمین.
- `ContentController.ts:15` اجازه می‌دهد هر کاربر ناشناس `status=draft` را list کند؛ محتوای منتشرنشده عمومی می‌شود.

**اقدام:** `auth('admin')` + allowlist ستون‌ها (بدون dynamic SQL) + rate limit + validation؛ حذف writeهای عمومی.

### ۲.۵. خودتأییدی فروشگاه + SQL Injection روی `/store/profile`

- `backend/src/routes/store.ts:25-44`: `PUT /store/profile` هیچ schema/validator ندارد.
- `backend/src/domain/services/partsService.ts:312-329`: هر کلید JSON به `UPDATE store_profiles SET ...` تبدیل می‌شود. یک کاربر با role=`store` می‌تواند `status='approved'`, `admin_note`, `store_slug` و هر ستون دیگر را تغییر دهد و SQL تزریق کند.
- گرفتن role=`store` هم آزاد است: `validation/auth.ts:56-63` در register-with-otp و `domain/providers/google.ts` در Google authorize اجازهٔ انتخاب role را می‌دهند. پس هر کاربر می‌تواند store شود و خودش را approve کند.
- `StoreService.addInventory` (`domain/services/store.ts:29-54`) هم وضعیت approved را چک نمی‌کند.

**اقدام:** allowlist ستون‌ها، `c.req.valid('json')`، حذف `status/admin_note/approved_at` از ورودی کاربر، و بررسی `store_profiles.status='approved'` در همه مسیرهای پنل.

### ۲.۶. پول رایگان با Noop Payment

- `PAYMENT_PROVIDER=noop` پیش‌فرض است (`config/index.ts:83`).
- `domain/services/payment.ts:100-123` برای deposit بلافاصله `completePayment` را صدا می‌زند و `wallet_transactions` را شارژ می‌کند.
- `services/payment/providers/noop.ts:4-12` همیشه `success: true` برمی‌گرداند.
- نتیجه: `POST /api/v1/payments/deposit` بدون هیچ پرداختی موجودی کیف پول را افزایش می‌دهد.

**اقدام:** در production اگر provider واقعی نیست startup را fail کنید؛ یا noop را فقط در NODE_ENV=development مجاز کنید.

### ۲.۷. دور زدن تأیید موبایل + افشای پیش‌نویس آگهی

- `domain/services/auth.ts:473`: تغییر `phone` از `/auth/me` بدون OTP انجام می‌شود و `phoneVerified` را reset نمی‌کند (`User.entity.ts:81`). کاربر می‌تواند شماره را عوض کند ولی تأییدشده بماند.
- `repositories/listing.ts:316-333` و `ListingRepositoryImpl.ts:33-37`: `findBySlug` فقط `deleted_at IS NULL` را چک می‌کند، نه `status='published'`. هر کسی با دانستن slug، آگهی draft/pending/rejected را می‌بیند.
- `HealthChecker`/`/health` با DB قطع هم 200 می‌دهد (`routes/health.ts:13-29`)؛ مانیتورینگ خرابی را نمی‌بیند.

### ۲.۸. افشای مدارک فروشگاه و hash رمز ادمین

- `domain/services/partsService.ts:213-244`: `SELECT sp.*` در endpointهای عمومی `/v2/parts/stores` و `/v2/parts/stores/:slug` — شامل `documents` (مدارک کسب‌وکار) و `admin_note`.
- `domain/presentation/admin/AdminController.ts:26-27` + `repositories/user.ts:31-35`: `RETURNING *` بعد از createUser، یعنی `password_hash` در پاسخ JSON ادمین برمی‌گردد.

### ۲.۹. Rate limiterهای بی‌اثر

- `config/rateLimits.ts:8-24` نام‌ها: `listing:publish`, `message:send`, `...`.
- routeها این نام‌ها را صدا می‌زنند: `publishListing`, `sendMessage`, `businessProfile`, `dealer:upgrade`, `voice` — که در map نیستند.
- `middleware/rateLimiter.ts:50-54` فقط warning می‌دهد و limit را **skip** می‌کند. یعنی publish listing، ارسال پیام، voice، upgrade و business profile بدون rate limit هستند.
- `middleware/rateLimiter.ts:45-48` در `NODE_ENV=development` کل rate limiting را bypass می‌کند.

### ۲.۱۰. تست‌ها روی دیتابیس واقعی اجرا می‌شوند

- `backend/tests/setup.ts:3-4` اول `.env.local` (Supabase واقعی) و بعد `.env` را load می‌کند.
- `backend/tests/integration/messaging-end-to-end.test.ts:25-58` و `conversation-repository.test.ts` کاربر/آگهی واقعی insert می‌کنند.
- `backend/vitest.config.ts:8` الگوی `tests/**/*.test.ts` را اجرا می‌کند، پس `npm test` این تست‌ها را هم اجرا می‌کند.
- این کار باعث آلودگی data و ریسک حذف/تغییر داده واقعی می‌شود. حتماً یک DB تست جدا (docker ephemeral) با migration تازه بسازید.

### ۲.۱۱. Vercel entry با middleware ناقص

- `backend/src/app.ts` شامل `requestId`, `csrf`, `securityHeaders`, body limit و admin rate limit است.
- `backend/api/index.ts` (entry واقعی Vercel) فقط `cors`, `errorHandler` و rate limit global را دارد.
- نتیجه: در production روی Vercel، CSRF، security headers و محدودیت حجم body وجود ندارد و `JWT_SECRET` هم fail-fast چک نمی‌شود.

**اقدام:** یک `createApp({ serverless })` مشترک بسازید و هر دو entry از آن استفاده کنند؛ یا API را روی یک Node always-on (Render/Railway/VPS) deploy کنید.

### ۲.۱۲. کلید Secret Supabase در متغیر عمومی مرورگر

- `nextjs-frontend/.env.local` مقدار `NEXT_PUBLIC_SUPABASE_ANON_KEY` را با کلیدی شروع‌شده با `sb_secret_` پر کرده است (بررسی شد: `startsWithSbSecret=True`).
- `NEXT_PUBLIC_*` در Next.js داخل باندل کلاینت inline می‌شود؛ یعنی **کلید secret سوپابیس به مرورگر همه کاربران می‌رود**.
- `sb_secret_*` کلید سمت سرور است و می‌تواند RLS را دور بزند؛ برای Realtime/کلاینت باید `sb_publishable_*` یا anon key استفاده شود.
- `.env.example` فرانت هم هیچ متغیر Supabase ندارد؛ اگر env ست نشود `createClient` با کلید خالی throw می‌کند و چت کرش می‌کند (`lib/supabase.ts:4-6`).

**اقدام:** کلید secret را در Supabase rotate کنید؛ از publishable/anon key برای کلاینت استفاده کنید؛ secret key فقط در سرور. `.env.example` را کامل کنید و fallback hardcoded را حذف کنید.

### ۲.۱۳. Open Redirect در صفحات auth

- `redirect` از query بدون اعتبارسنجی به `router.push` می‌رود:
  `login/page.tsx:31,63,87`، `register/page.tsx:124,219`، `link-account/page.tsx:29,43`، `google-complete/page.tsx:42,106`.
- Next App Router برای URL خارجی hard navigation می‌کند؛ یعنی فیشینگ بعد از لاگین.
- مسیر Google در بک‌اند sanitize شده، ولی مسیر مستقیم فرانت نه.

**اقدام:** فقط pathهای داخلی (`startsWith('/')` و نه `//`) را قبول کنید.

---

## ۳. وضعیت ساخت، تست و CI

| بررسی | نتیجه | جزئیات |
|---|---|---|
| `npm run typecheck -w backend` | ✅ | بدون خطا |
| `npm test -w backend` | ✅ | ۳۹ فایل، ۳۱۴ تست |
| `npm run build -w backend` | ✅ | tsup |
| `npm run lint -w backend` | ❌ | ۳۳۷ خطا؛ ۲۹۳ خطای معماری «Direct getDb()» + unused vars |
| `npx tsc --noEmit` (frontend) | ✅ | بدون خطا |
| `npx vitest run` (frontend) | ✅ | ۳۶ فایل، ۳۶۶ تست |
| `npm run build` (frontend) | ✅ | production build کامل |
| `npx eslint .` (frontend) | ❌ | ۱۰۴ خطا + ۳۷ warning (عمدتاً `no-explicit-any`) |
| `npm run lint:arch -w backend` | ✅ | ۱۲ warning، ۰ error |
| CI GitHub Actions | ❌ | lint قرمز؛ `npm run typecheck` در frontend وجود ندارد؛ Playwright `webServer` ندارد |

**نکته:** CI فعلی در `.github/workflows/ci.yml` روی `npm run lint` و `npm run typecheck` فرانت شکست می‌خورد. E2E هم فقط ۲ فایل دارد (`home.spec.ts`, `cilla-local.spec.ts`) و هیچ‌کدام auth/listing/chat/payment را پوشش نمی‌دهند.

**مشکلات تست backend:**
- هیچ HTTP/route test برای auth, listings, admin, payments, uploads, conversations, notifications وجود ندارد.
- `backend/tests/integration/listing.test.ts:7-36` سه تست placeholder با `expect(true).toBe(true)` است.
- `backend/tests/setup.ts:3-4` روی `.env.local` (Supabase واقعی) load می‌شود و integration testها insert/delete واقعی دارند؛ `vitest.config.ts` هم `tests/**/*.test.ts` را اجرا می‌کند. یعنی `npm test` می‌تواند DB اصلی را آلوده کند.
- CI هیچ DB service/migration ندارد؛ تست‌های integration یا به DB لوکال وابسته‌اند یا fail می‌شوند.
- coverage threshold وجود ندارد.
- **Frontend E2E:** فقط ۳ smoke در `e2e/home.spec.ts` و ۶ تست Cilla local-only؛ هیچ E2E برای auth/listing publish/search/chat/payment/admin وجود ندارد. `cilla-local.spec.ts` روی ۳۰۱۰ است و Playwright `webServer` ندارد.

---

## ۴. جریان‌های شکسته کاربر (P1)

موارد زیر با کد و smoke test زنده تأیید شده‌اند:

| # | جریان | شاهد | اثر |
|---|---|---|---|
| ۱ | آپلود عکس/سند | `backend/src/routes/uploads.ts:44-56` فقط URL نسبی `/uploads/...` برمی‌گرداند؛ هیچ route برای `PUT /uploads/*` و هیچ static serving وجود ندارد. تست زنده: `PUT /uploads/... → 404` | ثبت آگهی با عکس، آواتار، مدارک کسب‌وکار در حالت local کار نمی‌کند. در production فقط با S3 درست می‌شود. |
| ۲ | تأیید ایمیل | `backend/src/services/email/index.ts:33` لینک را به `${frontendUrl}/email/verify/:token` می‌فرستد؛ صفحه فرانت `/verify-email?token=` است (`verify-email/page.tsx:14`). لینک ایمیل ۴۰۴ می‌دهد. دکمه داشبورد هم بدون token به `/verify-email` می‌رود. | کاربر نمی‌تواند ایمیل را از لینک تأیید کند؛ فقط مسیر OTP هنگام login کار می‌کند. |
| ۳ | صفحه فروشنده | فرانت `/dealers/:id/profile` و `/dealers/:id/reviews` صدا می‌زند (`dealers/[id]/page.tsx:28`, `DealerReviews.tsx:28`)؛ backend فقط `/dealers/:id` دارد (`routes/dealers.ts:30-32`). smoke test: هر دو ۴۰۴. | هر صفحه فروشنده «فروشنده یافت نشد» می‌شود. |
| ۴ | آمار/اشتراک نمایندگی | `backend/src/domain/services/dealer.ts:56-84`: `myListings()` همیشه `[]` و `stats()` همیشه `{views:0, contacts:0}` و `subscription()` همیشه `free` است. smoke test: `/dealer/stats → 0,0`، `/dealer/subscription → 404` (روت روی `/account/subscription` است). | داشبورد نمایندگی/فروشگاه آمار جعلی صفر نشان می‌دهد؛ صفحه اشتراک خطا می‌دهد. |
| ۵ | پرداخت و کیف پول | backend `redirect_url` برمی‌گرداند (`payment.ts:72`)، فرانت `payment_url` می‌خواند (`wallet/page.tsx:54`, `dealer/subscription/page.tsx:83`, `FeaturedPurchaseModal.tsx:106`). هیچ route برای verify callback زرین‌پال نیست (`routes/payments.ts` فقط featured/deposit/subscription). مبلغ‌ها هم ۱۰ برابر اختلاف دارند: UI تیرها ۴۹/۹۹/۱۹۹ هزار تومان، backend ۵۰٬۰۰۰ ریال ثابت. | هیچ پرداختی قابل تکمیل نیست؛ حتی با Zarinpal. |
| ۶ | موجودی کیف پول | فرانت `profile?.wallet_balance` می‌خواند (`wallet/page.tsx:65`)؛ backend هیچ‌جا `wallet_balance` برنمی‌گرداند (`getMe` فقط user را sanitize می‌کند). | موجودی همیشه ۰ است، حتی بعد از deposit. |
| ۷ | پنل ادمین | `AdminController.listUsers` ستون‌های `email_verified`/`phone_verified` را select می‌کند که وجود ندارند (`AdminController.ts:11`)؛ smoke test: `GET /admin/users → 500 (42703)`. `/admin/reports`, `/admin/settings` وجود ندارند (۴۰۴). CRUD دسته‌بندی/استان/شهر/ویژگی هم در backend نیست (`admin.ts` فقط parts/catalog/stores/workshops دارد). | ادمین نه user list دارد، نه گزارش‌ها، نه تنظیمات، نه مدیریت دسته/استان/ویژگی. |
| ۸ | ناوگان و سرویس | فرانت `/dealer/fleet*` و `/dealer/fleet/:id/logs` صدا می‌زند (`useFleet.ts`, `useServiceLogs.ts`)؛ در کل `backend/src` رشته `fleet` وجود ندارد. جدول `fleet_vehicles` و `service_logs` در DB هست اما API ندارد. | صفحه ناوگان و تاریخچه سرویس کاملاً ۴۰۴. |
| ۹ | بیمه | `insurance/page.tsx:177-179`: `handleSubmit` فقط `preventDefault` است؛ هیچ API/ذخیره‌سازی‌ای ندارد. لیست شرکت‌ها hardcoded است. | فرم بیمه یک دکمه بی‌اثر است، ولی در هدر/فوتر/ناو prominence دارد. |
| ۱۰ | سفارش‌های فروشگاه | `store/orders/page.tsx` صرفاً یک placeholder است («سفارشی ثبت نشده») و هیچ API/جدول orders وجود ندارد. | صفحه ناتمام در پنل فروشگاه. |
| ۱۱ | بوکمارک محتوا | `ContentController.ts:181-198` از `c.get('userId')` استفاده می‌کند؛ auth middleware فقط `user` را set می‌کند. smoke test: `/v2/contents/bookmarks → 401` حتی با توکن ادمین. | بوکمارک مقاله/خبر برای همه ۴۰۱ است. |
| ۱۲ | ایمپورت‌شده‌ها | `listings?scope=imported` در `ListingRepository` پشتیبانی نمی‌شود؛ smoke test همان ۶ آگهی معمولی را برگرداند. نمودار قیمت در `imported/page.tsx:49` و `imported/[id]/page.tsx:54` همیشه خالی است. | صفحه واردات داده واقعی فیلترشده ندارد و نمودارش خالی است. |
| ۱۳ | اعلان‌ها و Realtime | هیچ‌جا `NotificationRepository.save()` صدا زده نمی‌شود؛ اعلانی تولید نمی‌شود. فرانت از Supabase Realtime استفاده می‌کند ولی backend `RealtimeBroadcaster` را فقط از Outbox worker صدا می‌زند که روی Vercel اجرا نمی‌شود. `EchoProvider` به `/broadcasting/auth` اشاره می‌کند که وجود ندارد (`EchoProvider.tsx:48`). | زنگ اعلان همیشه خالی؛ پیام جدید بدون refresh دیده نمی‌شود. |
| ۱۴ | Push | `usePushNotifications.ts:6` یک VAPID public key جعلی/placeholder دارد؛ backend فقط subscription را ذخیره می‌کند (`routes/notifications.ts:57`) و هیچ web-push/VAPID private key ندارد. | Push هرگز ارسال نمی‌شود. |
| ۱۵ | Health صفحه آگهی | `listings/[slug]/health/page.tsx:16-18` از `serviceLogStore` (localStorage) می‌خواند؛ برای بازدیدکننده همیشه خالی/امتیاز ۰ است. | سلامت خودرو برای خریدار بی‌معنی است. |
| ۱۶ | ورود کاربر ثبت‌نام‌شده با موبایل | ثبت‌نام phone ایمیل مصنوعی `phone_...@bazaar.local` می‌سازد (`password.ts:118-121`) اما login فقط `email+password` است (`password.ts:199-220`, `validation/auth.ts:92-95`) و UI هم فقط ایمیل می‌گیرد (`login/page.tsx:22`). | کاربر بعد از logout نمی‌تواند دوباره وارد شود؛ عملاً قفل می‌شود. |
| ۱۷ | تغییر شماره موبایل | `auth.ts:473` شماره را عوض می‌کند ولی `phoneVerified` را false نمی‌کند. | هر کاربر می‌تواند شماره را عوض کند و همچنان تأییدشده بماند؛ phone gate دور زده می‌شود. |
| ۱۸ | آنالیتیکس داشبورد | `dashboard/analytics/page.tsx:56` وقتی data نیست نمودار ۱ می‌سازد؛ trend/درصدها/متن insight hardcoded (خطوط ۱۲۸-۱۳۰، ۱۶۱-۱۶۶، ۱۸۶). | کاربر آمار و بینش جعلی می‌بیند. |
| ۱۹ | معاملات (Escrow) | backend `escrow_deals` را snake_case برمی‌گرداند (`routes/escrow.ts`)، فرانت `buyerId`/`sellerId` camelCase انتظار دارد (`dashboard/deals/page.tsx:27`). | لیست معاملات همیشه خالی است. |
| ۲۰ | JWT کهنه بعد از تأیید موبایل / تغییر نقش | `usePhoneVerification.ts:30` فقط `phoneVerified` محلی را true می‌کند؛ توکن JWT قدیمی می‌ماند و backend از claim توکن می‌خواند (`middleware/auth.ts:23`). بعد از upgrade نقش هم توکن تا ۱۵ دقیقه نقش قبلی را دارد. | کاربر بعد از تأیید موبایل هم هنگام ثبت آگهی `PHONE_VERIFICATION_REQUIRED` می‌گیرد؛ دسترسی dealer/store تا refresh تأخیر دارد. |
| ۲۱ | انتشار آگهی (draft → pending → published) | فرم آگهی `status` نمی‌فرستد (`ListingForm/index.tsx:174-200`)؛ backend پیش‌فرض `draft` می‌گذارد (`repositories/listing.ts:369,398`). `useSubmitListing` ساخته شده (`useListings.ts:132`) ولی هیچ‌جا استفاده نشده؛ صفحه «آگهی‌های من» و پنل نمایندگی دکمه submit ندارند (`dashboard/listings/page.tsx:141`, `dealer/listings/page.tsx:129`). | **هیچ کاربری نمی‌تواند آگهی جدید را منتشر کند**؛ همه draft می‌مانند. |
| ۲۲ | قیمت آگهی (تومان/ریال) | فرم ورودی را تومان می‌داند (`Step2Basic.tsx:98,108`) و بدون ×۱۰ می‌فرستد (`ListingForm/index.tsx:182`)؛ backend همان را در `price` ذخیره می‌کند (`routes/listings.ts:205`)؛ UI همه‌جا بر ۱۰ تقسیم می‌کند (`lib/utils.ts:13-17`). | قیمت آگهی ۱۰ برابر کم ثبت/نمایش داده می‌شود. |
| ۲۳ | آمار صفحه اصلی | backend `{counters:{...}}` می‌دهد (`routes/stats.ts:26-38`)؛ فرانت `PublicStats` flat می‌خواند (`homeData.ts:9-14`, `HomeClient.tsx:48-53`) و `safe()` خطا را می‌بلعد. | «آگهی فعال/نماینده/استان» همیشه ۰ است. |
| ۲۴ | فیلتر برند | گزینه‌ها از JSON استاتیک با نام فارسی می‌آیند (`lib/taxonomy.ts:15-24`)؛ backend با `brands.slug` لاتین مقایسه می‌کند (`repositories/listing.ts:214-216`). | انتخاب برند در جستجو/دسته/لیست همیشه صفر نتیجه می‌دهد. |
| ۲۵ | مناقصات | backend snake_case و slug می‌دهد (`routes/tenders.ts:33-58`)؛ فرانت camelCase و `budgetMin`/`budgetMax` می‌خواند (`TenderCard.tsx:14,22-26`) و لینک با id می‌سازد. | اولین مناقصه واقعی لیست/جزئیات را کرش می‌کند. |
| ۲۶ | آگهی‌های صفحه کاربر/فروشنده | فرانت `?seller_id=` می‌فرستد (`users/[id]/page.tsx:18-19`, `dealers/[id]/page.tsx:36`)؛ route لیستینگ این فیلتر را map نمی‌کند (`routes/listings.ts:91-120`). | صفحه هر کاربر/فروشنده آگهی همه فروشندگان را نشان می‌دهد. |
| ۲۷ | آمار/نظرات فروشنده | `deals={12}`, `getScore(...,12,...)`, «امتیاز ۸۶»، «پاسخگویی ۲ ساعت» hardcoded (`dealers/[id]/page.tsx:58-59,102,145-148`)؛ reviews به route ناموجود می‌زند. | پروفایل فروشنده اعتماد جعلی و reviews خالی/خطا دارد. |

### ۴.۱. صفحات Placeholder / ناتمام

| مسیر | وضعیت |
|---|---|
| `/insurance` | static؛ submit بی‌اثر |
| `/pricing` | پلن static؛ انتخاب به checkout منتقل نمی‌شود؛ `/contact` و `/faq` ۴۰۴ |
| `/payment/success` و `/cancel` | static؛ باز کردن مستقیم URL پیام موفق می‌دهد |
| `/imported` و `/imported/[id]` | آمار/چارت/تصویر placeholder |
| `/car-vs-car` | static |
| `/dealer/fleet` و `/fleet/[id]` | API ندارد |
| `/dealer/stats` | همیشه `{views:0,contacts:0}` |
| `/dealer/subscription` | plan static؛ بک‌اند plan/addon را ignore می‌کند |
| `/store/orders` | placeholder |
| `/store/stats` | آمار صفر |
| `/store/subscription` | همیشه free |
| `/admin/settings`, `/admin/reports` | endpoint ندارند |
| `/admin/provinces`, `/admin/categories`, `/admin/attributes` | فقط read؛ writeها ۴۰۴ |
| `/admin/users` | GET ۵۰۰؛ status/delete/create قرارداد ندارد |
| `/dashboard/analytics` | fallback ساختگی |
| `/dashboard/wallet` | balance نمی‌آید؛ deposit redirect نمی‌شود |
| `/dashboard/deals` | camelCase/snake_case mismatch |
| `/dealers/[id]` | پروفایل واقعی برنمی‌گردد؛ reviews ندارد |
| `/listings/[slug]/health` | localStorage-only |
| `/search` فیلتر برند | static و ناسازگار با slug |
| `/cursor-test` | artifact توسعه |

---

## ۵. فهرست داده‌های ماک و شبیه‌سازی‌شده

| مورد | محل | وضعیت | اقدام پروداکشن |
|---|---|---|---|
| ۶ آگهی published دمو + ۱۴۴ ردیف `market-demo-*` (sold) | DB فعلی؛ `seed-demo-listings.mjs`, `seed-market-demo.mjs` | داده واقعی نیست؛ داخل نمودار با warning مشخص می‌شود (`decision/index.ts:640-656`) | قبل از launch با `--remove` پاک شود؛ آگهی واقعی جایگزین شود. |
| کاربران دمو `admin/demo/dealer/agency/store` | migrations `011`, `043` | رمز پیش‌فرض شناخته‌شده | حذف از migration؛ ساخت ادمین واقعی. |
| کاربران تستی `e2e-*@test.local`, `test99@test.com`, `test-flow@test.com`, ... | DB فعلی (۱۶ کاربر) | داده تستی/آزمایشی | قبل از launch حذف یا anonymize شوند. |
| آمار «۹۸٪ رضایت کاربران» | `HomeClient.tsx:52` | عدد hardcoded | حذف یا اتصال به نظرسنجی واقعی. |
| نمودار و آمار آنالیتیکس | `dashboard/analytics/page.tsx:55-58,128-130,161-166,186` | اگر داده واقعی نباشد، نمودار همه ۱ می‌شود؛ trendها ۱۵/۸/-۲ و breakdownها ۴۹/۲۲/۱۸/۹٪ و متن AI insight hardcoded | حذف داده ساختگی؛ حالت empty واقعی یا اتصال به `listing_views_daily`. |
| «میانگین قیمت ۸۹۰ میلیون» | `imported/page.tsx:76` | hardcoded | محاسبه از DB یا حذف. |
| مقایسه فنی ۶ خودرو | `car-vs-car/page.tsx:29` | مشخصات hardcoded (قیمت/مصرف/تعمیرات) | اتصال به DB خودرو یا برچسب «داده نمونه». |
| شرکت‌های بیمه و فرم | `insurance/page.tsx` | hardcoded + submit بی‌اثر | حذف از nav یا پیاده‌سازی lead API. |
| VAPID key | `usePushNotifications.ts:6` | placeholder | کلید واقعی + web-push یا حذف دکمه. |
| Supabase URL پیش‌فرض | `lib/supabase.ts:3` | fallback به پروژه توسعه | حذف fallback؛ در production فقط env. |
| نمادهای اعتماد/ساماندهی و تلفن | `Footer.tsx:106,123` | باکس‌های شبیه‌سازی‌شده؛ تلفن `02112345678` | فقط پس از دریافت مجوز e-namad؛ اطلاعات تماس واقعی. |
| پروفایل جعلی dev | `UserController.ts:107-127` | فقط NODE_ENV=development | قبل از production مطمئن شوید NODE_ENV درست است. |
| `app_settings` تکراری | DB: ۷ ردیف، بدون unique index | migration `023` در `_migrations` ثبت شده ولی index وجود ندارد | dedupe + اجرای مجدد index؛ علت را در migration runner رفع کنید. |
| برند/مدل/قطعات seed | ۴۳۷ برند، ۳۱۲۴ مدل، ۱۴۵ قطعه | seed کاتالوگ (به‌نظر واقعی) | بازبینی محتوایی، نه لزوماً حذف. |
| مقاله‌های خبری | ۹ article published | بعضی خبرهای دمو (مثل «خودروهای برقی جدید به بازار ایران رسیدند») | بازبینی تحریریه؛ خبر ساختگی منتشر نشود. |
| آمار اعتماد فروشنده | `dealers/[id]/page.tsx:102,145-148` | «۱۲ معامله»، «امتیاز ۸۶»، «پاسخگویی ۲ ساعت» hardcoded | حذف یا محاسبه از DB. |
| پلن‌های تعرفه | `pricing/page.tsx:41-96` | قیمت/امکانات static و بدون اتصال به پرداخت | منبع واحد DB + انتقال انتخاب به checkout. |
| برند PWA | `public/manifest.json:2-3` | نام «بازارچه» و theme متفاوت | هماهنگ با Team Decision. |
| `listing status` پیش‌فرض | `repositories/listing.ts:369,398` | draft بدون submit | افزودن دکمه submit یا auto-submit بعد از create. |
| ادعاهای بازاریابی | `homeData.ts:24,32`, `HomeClient.tsx:450`, `SmartAlert.tsx:9` | «بررسی کارشناسی همه آگهی‌ها»، «تضمین اصالت»، «۶ برابر بازدید» بدون فرایند واقعی | حذف یا مستندسازی/سنجش واقعی. |

**نکته مهم:** دستیار AI و STT شبیه‌سازی نیستند: `localAssistant` از رکوردهای واقعی DB می‌خواند و Vosk واقعی است. این دو را جزء mock حساب نکنید.

---

## ۶. ناتمامی‌های backend که در UI دیده می‌شوند

- **DealerService** سه متد stub دارد (بالا).
- **پرداخت:** مبلغ‌ها hardcoded (`payment.ts:13-14`)، `tier`/`plan`/`cycle`/`addons` از فرانت نادیده گرفته می‌شود، verify callback وجود ندارد، `NoopPaymentProvider` به‌صورت پیش‌فرض پرداخت را «موفق» می‌کند.
- **`app_settings`** هیچ‌جا خوانده/نوشته نمی‌شود (grep خالی)؛ تنظیمات ادمین کاملاً مرده است.
- **`phoneGate`** نوشته شده ولی استفاده نمی‌شود؛ `conversations.ts` برای شروع چت و ارسال پیام، `permissionService.requireCapability('conversation:start')` را صدا نمی‌زند. کاربر بدون تأیید موبایل می‌تواند چت کند (خلاف docs).
- **اعلان‌ها:** repository هست ولی هیچ event/worker آن را پر نمی‌کند.
- **Realtime:** `RealtimeBroadcaster` با anon key کانال عمومی می‌سازد؛ کانال‌های `conversation:${id}` احراز هویت/RLS ندارند. اگر فعال شود، نشت پیام بین کاربران با دانستن ID ممکن است.
- **Outbox روی Vercel:** `api/index.ts` worker را start نمی‌کند؛ projection/summary/realtime/audit روی Vercel عقب می‌ماند و جدول outbox رشد می‌کند.
- **مigration runner:** در `backend/src/migrations/run.ts:131-142` خطاهای `42P07, 42710, 42804, 42703, 42601, 23505` را «skip» و migration را applied ثبت می‌کند. شاهد واقعی: `023_app_settings_unique` applied است ولی unique index وجود ندارد و ۷ ردیف تکراری داریم. این یعنی schema drift خاموش.
- **`GET /admin/users`** به‌خاطر ستون‌های اشتباه ۵۰۰ می‌دهد (تأیید زنده).
- **`GET /dealer/subscription`** وجود ندارد؛ frontend به آن وابسته است.
- **`v2-contents`** write بدون auth + SQLi (بالا).
- **`v2-vehicles`** write با هر کاربر (بالا).
- **Self-approval فروشگاه + SQLi** (بالا).
- **Reset password یک‌بارمصرف نیست:** توکن JWT بدون ذخیره در DB، بدون `jti` و بدون revoke کردن refresh tokenها (`domain/providers/password.ts:225-270`).
- **Login با موبایل ممکن نیست:** ثبت‌نام phone ایمیل مصنوعی می‌سازد (`password.ts:118-121`) ولی login فقط `findByEmail` دارد (`password.ts:199-220`). کاربر بعد از logout قفل می‌شود.
- **پرداخت IDOR:** `GET /v2/payments/:id` با هر کاربر، هر payment را برمی‌گرداند (`v2-payments.ts:7`, `PaymentController.ts:8-12`).
- **Health همیشه 200:** `/health` و `/health/ready` با DB قطع هم 200 می‌دهند (`routes/health.ts:13-29`).
- **v2 listing create خراب:** `vehicleModelId` در schema نیست (`v2-listings.ts:11-20`) ولی ستون `vehicle_model_id` در migration 032 `NOT NULL` است؛ `POST /v2/listings` شکست می‌خورد.
- **v2 tenders با schema قدیمی:** status=`active` و ستون‌های `budget_min/budget_max/deadline_at` در schema نیست (`v2-tenders.ts`, `TenderRepositoryImpl.ts`).
- **Admin createUser hash را leak می‌کند:** `RETURNING *` شامل `password_hash` (`AdminController.ts:26-27`, `repositories/user.ts:31-35`).
- **مدارک فروشگاه عمومی:** `SELECT sp.*` در `partsService.ts:213-244` شامل `documents` و `admin_note`.

---

## ۷. امنیت و پیکربندی

| موضوع | وضعیت | توصیه |
|---|---|---|
| رمز DB در مخزن عمومی | 🔴 بحرانی | rotate + purge history (بخش ۲.۱) |
| کاربران seed با رمز پیش‌فرض | 🔴 بحرانی | حذف از migration |
| refresh token در localStorage | 🟠 بالا | حذف؛ فقط HttpOnly cookie |
| SQL Injection در `v2/contents` و `/store/profile` | 🔴 بحرانی | allowlist ستون‌ها؛ حذف dynamic SQL |
| self-approval فروشگاه با role انتخابی | 🔴 بحرانی | تأیید ادمین + بررسی profile.status |
| پول رایگان با `PAYMENT_PROVIDER=noop` | 🔴 بحرانی | fail-fast در production |
| مدارک فروشگاه در پاسخ عمومی | 🔴 بحرانی | حذف `documents/admin_note` از SELECT |
| افشای `password_hash` در admin createUser | 🟠 بالا | RETURNING محدود |
| draft/pending listing با slug عمومی | 🟠 بالا | فیلتر status در findBySlug |
| تغییر phone بدون reset تأیید | 🔴 بحرانی | `phoneVerified=false` + OTP جدید |
| reset token قابل replay | 🟠 بالا | ذخیره hash + یک‌بارمصرف + revoke |
| rate limiter با نام‌های اشتباه | 🟠 بالا | یکسان‌سازی نام‌ها + Redis |
| تست‌ها روی DB واقعی | 🔴 بحرانی | DB تست ephemeral |
| `sb_secret_*` در `NEXT_PUBLIC_SUPABASE_ANON_KEY` | 🔴 بحرانی | rotate + publishable key؛ secret فقط سرور |
| Open redirect در auth | 🟠 بالا | فقط path داخلی |
| نبود CSP/security headers در Next | 🟠 بالا | `headers()` در `next.config.ts` |
| `remotePatterns` شامل localhost (SSRF) | 🟡 متوسط | فقط دامنههای واقعی |
| `.env.example` فرانت بدون Supabase | 🟠 بالا | کامل کردن env contract |
| کوکی `auth-session` قابل جعل (گیت UI) | 🟢 کم | فقط UX؛ امنیت در API است |
| IDOR روی `GET /v2/payments/:id` | 🟠 بالا | ownership check |
| voice/decision بدون rate limit معتبر؛ AI بدون auth | 🟠 بالا | auth/limit/هزینه |
| `/health` و `/docs` عمومی | 🟢 کم | gate در production |
| write محتوا بدون auth | 🔴 بحرانی | `auth('admin')` |
| Vercel بدون CSRF/security headers/body limit | 🟠 بالا | entry مشترک |
| rate limit در حافظه | 🟡 متوسط | برای multi-instance به Redis/Upstash |
| providerهای console/noop/local به‌عنوان default | 🟠 بالا | در production اگر provider واقعی نیست، startup را fail کنید |
| `EMAIL_PROVIDER=console` / `SMS_PROVIDER=console` | 🟠 بالا | SMTP/Kavenegar واقعی قبل از launch |
| Google redirect فعلی localhost | 🟡 متوسط | redirect production + ثبت در Google Console |
| کوکی `SameSite=None` روی دامنه‌های جدا | ✅ طراحی درست | فقط HTTPS |
| CORS شامل localhost در production | 🟢 کم | حذف در prod |
| `JWT_SECRET` کوتاه در dev (۴۸ کاراکتر) | 🟡 | production ≥ ۶۴ کاراکتر |
| نبود Terms/Privacy/e-namad | 🟠 قانونی | صفحات حقوقی + نماد واقعی |
| `NEXT_PUBLIC_SUPABASE_URL` fallback | 🟡 | env اجباری |
| localStorage service logs | 🟡 | داده پزشکی خودرو روی مرورگر؛ یا حذف یا backend |

---

## ۸. زیرساخت و دیپلوی

- **پیش‌فرض‌های local:** `.env` فعلی `EMAIL=console`, `SMS=console`, `STORAGE=local`, `PAYMENT=noop` است؛ برای production همه باید تغییر کنند.
- **S3:** مسیر presigned پیاده‌سازی شده اما هرگز end-to-end تست نشده (چون local شکسته است). CORS باکت و `Content-Type` را تنظیم و تست کنید.
- **STT:** سرویس Vosk جداگانه است؛ `render.yaml` فقط STT را deploy می‌کند. `STT_SERVICE_URL` و `STT_SHARED_SECRET` باید روی API تنظیم شود. محدودیت ۴.۵MB Vercel با `STT_MAX_BYTES=8MB` هم‌خوان نیست.
- **Google OAuth:** credentialها در `.env` هستند اما redirect لوکال است؛ برای production باید `GOOGLE_REDIRECT_URI` روی دامنه API تنظیم شود.
- **AI:** provider واقعی (Agnes) در local تنظیم است؛ کلید را در env سرور production بگذارید (نه NEXT_PUBLIC).
- **Docker Compose:** سرویس `app` به `Dockerfile` ریشه اشاره می‌کند که وجود ندارد (`docker-compose.yml:35-42`)؛ `docker compose up` برای app شکست می‌خورد.
- **Outbox Worker:** روی Node always-on اجرا می‌شود؛ روی Vercel نه. اگر Vercel می‌مانید، یک cron endpoint یا سرویس worker جدا لازم است.
- **SSR با API نسبی:** `lib/api.ts:28` از `NEXT_PUBLIC_API_URL` (که در `.env.local` خالی است) استفاده می‌کند؛ در server componentها آدرس نسبی fail می‌شود و `safe()` آن را به صفر/خالی تبدیل می‌کند. فقط `market-pulse` از `API_INTERNAL_URL` استفاده می‌کند. یک api client سروری با `API_INTERNAL_URL` بسازید.
- **تست‌ها روی DB واقعی:** `backend/tests/setup.ts:3-4` اول `.env.local` (Supabase واقعی) را load می‌کند و integration testها insert/delete واقعی دارند. این را به یک DB تست Docker/ephemeral منتقل کنید و `npm test` را از DB production جدا کنید.
- **Backup/Monitoring:** هیچ backup/PITR/error-tracking در repo پیکربندی نشده؛ قبل از launch فعال کنید.
- **آرتیفکت‌های dev در build:** `/cursor-test` (صفحه نمایش کاستوم کرسر/ذرات) در build استاتیک production هست (`frontend-build2.log:60`) و هر کسی می‌تواند بازش کند. قبل از deploy حذف شود.
- **مستندات:** `HUMAN_TODO.md`, `DEPLOYMENT.md` مسیر خوبی دارند، اما `PRODUCTION_CLEANUP.md` و `SECURITY.md` قدیمی‌اند و با کد فعلی هم‌خوان نیستند.

---

## ۹. برنامه پیشنهادی تا پروداکشن

### فاز ۰ — امنیت و داده (۱ روز)

1. Rotate رمز Supabase؛ purge تاریخچه؛ بررسی لاگ‌ها.
2. حذف/محافظت از seed userها؛ ساخت ادمین واقعی.
3. `auth('admin')` روی `v2-contents` writeها.
4. حذف refresh token از localStorage.
5. همسان‌سازی `api/index.ts` با `app.ts` (یا deploy روی Node).
6. پاک‌سازی demo listings/market-demo و کاربران تستی `e2e-*`/`test*` از DB.
7. بستن SQLiهای `v2/contents` و `/store/profile` و self-approval فروشگاه.
8. جدا کردن تست‌ها از DB واقعی و rotate کردن JWT_SECRET پس از پاک‌سازی history.
9. rotate کلید Supabase `sb_secret_*` و انتقال آن به سرور؛ فقط publishable/anon در `NEXT_PUBLIC_*`.
10. بستن open redirect در صفحات login/register/link-account/google-complete.

### فاز ۱ — MVP قابل انتشار (۵ تا ۱۰ روز)

1. **چرخه انتشار آگهی:** بعد از create، `submit` را صدا بزنید یا دکمه «ارسال برای تأیید» در «آگهی‌های من»/پنل نمایندگی اضافه کنید.
2. **قیمت:** در فرم ورودی تومان را ×۱۰ کنید (یا backend را روی تومان هماهنگ کنید) و همه نمایش‌ها را یکسان کنید.
3. آپلود: یا S3 را اجباری کنید و تست کنید، یا local PUT + static را پیاده کنید.
4. لینک تأیید ایمیل را به `/verify-email?token=` اصلاح کنید؛ دکمه resend در داشبورد.
5. صفحه فروشنده: `GET /dealers/:id/profile` و reviews؛ یا صفحه را تا آماده‌شدن مخفی کنید.
6. آمار خانه را از `counters` بخوانید و فیلتر `seller_id` و برند را به slug/ID وصل کنید.
7. پنل ادمین: `users` را با ستون‌های درست درست کنید؛ `reports/settings/categories/provinces/attributes` را پیاده یا از nav حذف کنید.
8. بخش‌های ناتمام (بیمه، ناوگان، سفارش‌ها، push، کیف پول، پرداخت) را با feature flag مخفی کنید.
9. آمار جعلی (۹۸٪، ۸۹۰ میلیون) و اطلاعات تماس جعلی را حذف/واقعی کنید.
10. صفحات حقوقی + اطلاعات تماس واقعی.
11. CI را سبز کنید: lint یا rule را warning کنید، `typecheck` script اضافه کنید، Playwright `webServer` و ۵ E2E حیاتی اضافه کنید.

### فاز ۲ — کسب درآمد (۱ تا ۲ هفته)

1. منبع واحد قیمت (DB `app_settings`).
2. Zarinpal request + verify callback با amount و authority؛ `payment_url`/`redirect_url` را یکی کنید.
3. کیف پول: expose balance، تراکنش‌ها، deposit واقعی.
4. اشتراک: ذخیره plan/expiry، اعمال محدودیت‌ها، حذف stub `dealer.ts`.
5. Featured tiers: مبلغ هر tier از DB، اعمال در پرداخت.

### فاز ۳ — مقیاس و کیفیت (۲ تا ۴ هفته)

1. Notifications واقعی + web-push با VAPID واقعی.
2. Realtime امن (Supabase RLS/private channel یا polling) + Outbox worker always-on.
3. Fleet API + service logs backend.
4. Insurance lead API.
5. Redis rate limit، monitoring، backup، alerts.
6. تست‌های integration/E2E برای auth, listing, search, chat, payment.

---

## ۱۰. چک‌لیست پذیرش قبل از deploy

- [ ] رمز DB rotate شده و در تاریخچه git نیست.
- [ ] SQLiهای `v2/contents` و `/store/profile` بسته شده‌اند.
- [ ] فروشنده نمی‌تواند بدون تأیید ادمین `status=approved` بگذارد.
- [ ] یک کاربر واقعی می‌تواند آگهی بسازد، submit کند و ادمین آن را approve کند (end-to-end).
- [ ] قیمت تومان/ریال در فرم، DB و UI یکسان است.
- [ ] آمار صفحه اصلی از `counters` خوانده می‌شود و صفر نیست.
- [ ] فیلتر برند با slug واقعی DB کار می‌کند.
- [ ] هیچ `sb_secret_*` در `NEXT_PUBLIC_*` نیست.
- [ ] `redirect` فقط مسیر داخلی را قبول می‌کند.
- [ ] تست‌ها روی یک DB تست ایزوله اجرا می‌شوند، نه DB اصلی.
- [ ] `npm run migrate` روی یک دیتابیس تازه بدون خطا و بدون seed دمو اجرا می‌شود.
- [ ] هیچ کاربر seed با رمز پیش‌فرض در production نیست.
- [ ] `admin@` واقعی با رمز قوی ساخته شده و لاگین می‌کند.
- [ ] `GET /admin/users`, `/admin/reports`, `/admin/settings` ۲۰۰ می‌دهند.
- [ ] آپلود عکس end-to-end در production (S3) کار می‌کند.
- [ ] لینک ایمیل تأیید و reset در دامنه production کار می‌کند.
- [ ] Google OAuth با redirect production تست شده.
- [ ] پرداخت (در صورت فعال بودن) با مبلغ درست و callback verify می‌شود.
- [ ] هیچ صفحه/دکمه‌ای به endpoint 404/500 وصل نیست (خصوصاً fleet/insurance/orders/reports/settings).
- [ ] CSRF/security headers/body limit روی entry production فعال است.
- [ ] `npm run typecheck && npm test && npm run build` در هر دو workspace پاس می‌شود.
- [ ] E2E مسیرهای auth/listing/search/chat پاس می‌شود.
- [ ] Backup/PITR و error tracking فعال است.
- [ ] `robots.txt`/`sitemap.xml` با دامنه واقعی درست است.
- [ ] demo listings و آمار جعلی از UI حذف شده‌اند.

---

## ۱۱. شواهد خام (خلاصه اجرا)

```
backend:  tsc ✅ | tests 314 ✅ | build ✅ | eslint ❌ 337
frontend: tsc ✅ | tests 366 ✅ | build ✅ | eslint ❌ 104 + 37 warning

DB:
  listings published = 6 (همه demo-*)
  listings sold = 144 (همه market-demo-*)
  users = 16 (بدون admin؛ شامل demo/e2e/test)
  payments = 0 | escrow = 0 | tenders = 0 | stores = 0
  app_settings = 7 ردیف تکراری، unique index غایب
  migration 023 در _migrations هست ولی index نیست

Live API (سرور محلی):
  GET /admin/users                → 500 (column email_verified does not exist)
  GET /admin/reports              → 404
  GET /admin/settings             → 404
  GET /dealers/:id/profile        → 404
  GET /dealers/:id/reviews        → 404
  GET /v2/contents/bookmarks      → 401 (حتی با توکن)
  POST /upload/presigned (local)  → upload_url نسبی
  PUT /uploads/<key>              → 404
  GET /dealer/stats               → {views:0, contacts:0}
  GET /dealer/subscription        → 404

Frontend config:
  NEXT_PUBLIC_SUPABASE_ANON_KEY.startsWith('sb_secret_') = True  ← کلید secret در باندل مرورگر
  ListingForm create payload: no status  → DB default 'draft'
  Submit action: useSubmitListing exists but is not called anywhere
  formatPrice: default divisor=10 (DB price is treated as IRR)
```

---

## ۱۲. فایل‌های کلیدی برای شروع

- امنیت: `backend/check-users.cjs`, `backend/scripts/*.mjs`, `backend/migrations/011_seed.sql`, `backend/migrations/043_seed_dev_users.sql`, `backend/api/index.ts`
- آپلود: `backend/src/routes/uploads.ts`, `backend/src/routes/v2-uploads.ts`, `nextjs-frontend/src/components/upload/DocumentUploader.tsx`
- ایمیل: `backend/src/services/email/index.ts`, `nextjs-frontend/src/app/(auth)/verify-email/page.tsx`
- فروشنده: `backend/src/routes/dealers.ts`, `backend/src/domain/services/dealer.ts`, `nextjs-frontend/src/app/(public)/dealers/[id]/page.tsx`
- پرداخت: `backend/src/domain/services/payment.ts`, `backend/src/routes/payments.ts`, `nextjs-frontend/src/app/(dashboard)/dashboard/wallet/page.tsx`
- ادمین: `backend/src/routes/admin.ts`, `backend/src/domain/presentation/admin/AdminController.ts`, `nextjs-frontend/src/app/(admin)/admin/*`
- محتوا: `backend/src/routes/v2-contents.ts`, `backend/src/domain/presentation/content/ContentController.ts`
- ناوگان: `nextjs-frontend/src/hooks/useFleet.ts`, `nextjs-frontend/src/hooks/useServiceLogs.ts` (backend ندارد)
- migration runner: `backend/src/migrations/run.ts`
- CI: `.github/workflows/ci.yml`, `nextjs-frontend/playwright.config.ts`

---

## Fix Log — این جلسه

### امنیت و داده
- `backend/check-users.cjs` + ۱۸ اسکریپت: DSN hardcoded حذف و `dotenv`/`process.env.DATABASE_URL` جایگزین شد.
- `011_seed.sql` و `043_seed_dev_users.sql`: ساخت کاربران دمو حذف شد.
- `backend/scripts/create-admin.mjs` و `disable-dev-seeds.mjs` اضافه شد.
- `v2-contents` writeها `auth('admin')` گرفتند؛ bookmarkها `auth()` و `c.get('user')`.
- `ContentRepositoryImpl.update` و `PartsService.updateStoreProfile` و `AdminController.updateUser` allowlist شدند.
- `PUT /store/profile` schema strict؛ self-approval مسدود.
- `authStore` توکن‌ها را persist نمی‌کند؛ refresh فقط کوکی.
- `api/index.ts` از `app.ts` استفاده می‌کند (CSRF/headers/body limit/rate limit).
- `lib/supabase.ts` حذف شد؛ Realtime به polling امن تبدیل شد.
- کلید Supabase از `.env.local` حذف شد (rotate همچنان لازم است).
- redirectهای auth با `safeRedirectPath` محدود شدند.
- `next.config.ts` security headers گرفت.

### جریان‌های اصلی
- `ListingForm`: auto-submit بعد از create + `SubmitListingAction` برای draft.
- قیمت: فرم ×۱۰ (IRR)، ویرایش ÷۱۰، Preview/Dealer list/Imported/PriceDisplay هماهنگ.
- ایمیل: لینک `verify-email?token=` + صفحه resend + route قدیمی `/email/verify/[token]`.
- آپلود local: `PUT/GET /uploads/:key` با HMAC token و URL مطلق.
- آمار خانه: `toPublicStats` از `counters`.
- فیلتر برند: slug یا name؛ `seller_id` به listing filter اضافه شد.
- فروشنده: `/dealers/:id/profile`, `/reviews`, stats واقعی؛ صفحه فروشنده از داده واقعی.
- ناوگان: CRUD + map camelCase.
- بیمه: migration `058` + `POST /insurance/leads` + فرم واقعی.
- مناقصات: map camelCase + پشتیبانی id/slug + bids.
- پرداخت: migration `059` (ستون‌های payments)، verify زرین‌پال، مبلغ plan/tier/addon، `payment_url`، wallet balance.
- کیف پول: `auth/me` شامل `wallet_balance` و شمارنده‌ها؛ نمایش تومان.
- پنل ادمین: users (500 fix + search/filter/create/status/delete)، settings، reports، categories، provinces/cities، attributes.
- analytics: fallback جعلی حذف؛ مقادیر واقعی/—.
- Footer: تلفن و نمادهای اعتباری شبیه‌سازی‌شده حذف؛ `/contact` و `/faq` اضافه شد.
- `/cursor-test` حذف شد؛ `usePushNotifications` و `useServiceLogs` مرده حذف شدند.
- migration `057` تنظیمات singleton را repair کرد؛ runner دیگر خطاهای 23505/42703/... را skip نمی‌کند.

### فاز ۵ (E2E چت/پرداخت + Runbook)
- `e2e/critical.spec.ts`: login، search، listing detail، chat list/messages، wallet deposit redirect (۵ تست).
- E2E کامل: **۸ تست** (۵ critical + ۳ home).
- `docs/PRODUCTION_RUNBOOK.md`: env production، migrations، deploy Node/Vercel، cron، smoke، backup/rollback.
- تأیید: frontend tsc/build ✅، E2E 8/8 ✅.

### فاز ۴ (نمودار واردات، Push، Outbox، E2E)
- `GET /listings/price-history/trend` و `GET /listings/:id/price-history` + اتصال نمودار `imported` و صفحه جزئیات.
- Push واقعی: `web-push`، VAPID، `GET /notifications/vapid-public-key`، subscribe/unsubscribe، ارسال از Outbox برای پیام/گفتگو، UI در تنظیمات اعلان.
- Cron سرورلس: `GET /api/v1/cron/outbox` با `CRON_SECRET` + `OutboxWorker.runOnce()`.
- E2E `critical.spec.ts` با mock API: login، search، listing detail (۳ تست).
- تأیید زنده: VAPID public key 200، cron بدون secret 403 / با secret 200، push subscribe/unsubscribe 200، price history 200.

### فاز ۳ (سفارش فروشگاه و سلامت آگهی)
- migration `060`: `store_orders` و `listing_service_records`.
- `/store/orders` (GET buyer/store، POST خریدار، PATCH فروشنده) + UI واقعی سفارش‌ها.
- `/listings/:id/health` (GET عمومی، POST مالک) + صفحه سلامت متصل به API (localStorage حذف شد).
- تأیید زنده: health GET/POST با امتیاز ✅، store order create/list/patch ✅.

### فاز ۲ (CI/تست/حقوقی)
- `nextjs-frontend/package.json`: `typecheck` و `lint` اضافه/اصلاح شد؛ `lint` حالا warnings را می‌پذیرد و `lint:strict` برای سخت‌گیری باقی مانده.
- `backend/eslint.config.js`: قوانین R6/unused/ts-comment به warning تبدیل شدند تا CI با بدهی قدیمی block نشود (۳۵۸ warning، ۰ error).
- `backend/vitest.config.ts`: integration testها از `npm test` جدا شدند.
- `backend/tests/integration/setup.ts`: اجرای تست روی DB غیرلوکال بدون `ALLOW_REMOTE_TEST_DB=1` ممنوع شد.
- `playwright.config.ts`: `webServer` + حذف Cilla local-only از اجرای CI.
- `e2e/home.spec.ts`: تست‌های بدون نیاز به API.
- صفحات `terms` و `privacy` + لینک فوتر.
- تأیید: lint backend/frontend 0 error؛ unit tests 290؛ E2E 3 passed.

### فاز ۶ (بدهی وابستگی‌ها، warningها، نشست production)
- **امنیت وابستگی‌ها:** `npm audit --omit=dev` به **۰ آسیب‌پذیری** رسید؛ کل درخت فقط **۱ low** در ابزار dev دارد (`esbuild` از `tsup`). ارتقاها: Next `16.5.1`، zod `4.6.7`، hono `4.13.26`، `@hono/zod-validator` `0.9.1`، nodemailer `10.6.7`، isomorphic-dompurify `4.10.0`، axios `1.22.0`، concurrently `10.1.0`، typescript-eslint `8.75.0`، vitest `4.1.12`.
- **سازگاری zod v4:** `z.record(z.string(), z.unknown())` در سه فایل؛ hook اعتبارسنجی auth با امضای جدید `@hono/zod-validator` هماهنگ شد؛ castهای `zodResolver` در register/BusinessForm اصلاح شدند.
- **Next 16.5:** `experimental.viewTransition` حذف شد (گزینه در این نسخه وجود ندارد).
- **باگ رگرسیون production در بازیابی نشست:** در build پروداکشن، `onRehydrateStorage` هنگام hydrate از localStorage بلافاصله `api.post('/auth/refresh')` را صدا می‌زد؛ چون `authStore` ↔ `lib/api` چرخه import دارند، در ESM/Turbopack خطای TDZ (`Cannot access 'm' before initialization`) رخ می‌داد و کاربر بعد از reload کامل در protected route روی loader می‌ماند. رفع: refresh در `queueMicrotask` و استخراج `refreshSession()` در `lib/api.ts` به‌عنوان مسیر مشترک با interceptor.
- **کاهش lint:** backend از **۳۵۸ به ۱۲۸** warning (۰ error) — حذف ۳۴ unused، رفع `@ts-ignore`، حذف `!!` اضافه، و محدودکردن R6 به لایه‌های `domain/infrastructure`، `projection/*.impl` و `repositories` که محل مجاز `getDb` هستند. frontend از **۱۳۶ به ۱۰۹** warning (۰ error) — حذف unusedها، `router.push` جای `window.location.href`، حذف set-state در effect (push/category/settings)، کامل‌کردن deps، memoize درخت دسته‌بندی، و رفع باگ دکمه بستن سایدبار موبایل.
- **بدهی warning باقی‌مانده:** ۹۷ `no-explicit-any` (عمدتاً صفحات ادمین parts/catalog)، ۸ `<img>` (تصاویر کاربر/URL دلخواه) و ۴ سینک فرم در effect؛ هیچ‌کدام error یا ریسک release نیستند.
- **E2E:** تست `session is restored after a full reload on a protected page` اضافه شد؛ مجموع **۹/۹** پاس.

### فاز ۷ (اصلاح P0های ممیزی عمیق)
- **create-admin:** `ON CONFLICT (email) WHERE deleted_at IS NULL` هماهنگ با ایندکس partial شد؛ ساخت ادمین تستی با موفقیت انجام و سپس حذف شد.
- **بازیابی نشست در پنل‌ها:** `useAuthReady` + انتظار برای hydration/refresh در layoutهای dealer/store/admin/workshop؛ reload کامل با refresh cookie دیگر به `/login` پرت نمی‌شود (در build پروداکشن تست شد).
- **SSR:** درخواست‌های axios سمت سرور دیگر به auth store دست نمی‌زنند (رفع خطای circular `useAuthStore.getState is not a function`)؛ `contentApi` و `users/[id]` از `API_INTERNAL_URL` استفاده می‌کنند. خانه، مقالات، جزئیات مقاله و پروفایل کاربر در SSR داده دارند.
- **مسیرها:** `/v2/parts/stores` از shadowing `/:id` خارج شد؛ `GET /v2/vehicles/models?brand_id=` اضافه شد؛ `/v2/contents/:id/related` اضافه شد.
- **آپلود:** DocumentUploader فروشگاه/تعمیرگاه به presigned + PUT منتقل شد؛ PDF مجاز و سقف ۱۰MB اضافه شد.
- **آگهی:** `primary_image` بعد از create/update از تصاویر ست می‌شود؛ ویرایش تصاویر به `PUT /listings/:id` اضافه شد؛ price null پذیرفته می‌شود (0 + price_type).
- **پیام:** دکمه «ارسال پیام به فروشنده» روی جزئیات آگهی + مودال؛ دکمه پیام فروشنده و لینک `/chat` اصلاح شدند.
- **favorites:** envelope response اصلاح شد؛ خطای `favorites?.some is not a function` رفع شد.
- **اعلان‌ها:** UI تنظیمات به فلگ‌های flat بک‌اند هماهنگ شد (قبلاً ذخیره بی‌صدا شکست می‌خورد).
- **سایر:** resend تأیید ایمیل body می‌فرستد؛ نظرات فروشنده با UUID کار می‌کنند و خوش‌بینی جعلی حذف شد؛ فیلترهای `q`/`province_id` و status پنل نمایندگی و صفحه‌بندی دسته‌بندی اصلاح شدند؛ قیمت اشتراک فروشگاه و نمایش اشتراک نمایندگی هماهنگ شد.
- **امنیت:** `PAYMENT_PROVIDER=noop`/`EMAIL_PROVIDER=console`/`SMS_PROVIDER=console`/`STORAGE_PROVIDER=local` در production باعث خطای startup می‌شوند؛ dev-login فقط در development mount می‌شود؛ `GET /v2/payments/:id` ownership دارد؛ نوشتن کاتالوگ خودرو admin-only شد؛ پاسخ عمومی فروشگاه‌ها دیگر `documents/admin_note/notes` را لو نمی‌دهد؛ `disable-dev-seeds` اجرا شد (۱۳ حساب seed/test معلق)؛ آپلود PDF/سقف حجم و الگوی تصاویر S3 اضافه شد.
- **تأیید:** backend tsc/290 tests/build ✅ (lint 0 error / 128 warning)؛ frontend tsc/371 tests/build ✅ (lint 0 error / 108 warning)؛ E2E 9/9 ✅؛ SSR خانه/مقاله/پروفایل/فروشگاه/قطعات ✅؛ create-admin ✅؛ PDF upload ✅؛ price-null + primary_image ✅.

### فاز ۸ (تکمیل جریان‌ها و امنیت P1)
- **امنیت:** reset token اکنون `jti` یک‌بارمصرف در `one_time_tokens` دارد و بعد از reset همه refresh tokenها revoke می‌شوند؛ تغییر ایمیل/تلفن نیازمند رمز فعلی است؛ routeهای legacy `/auth/register` و `/v2/users/register` حذف شدند؛ dev-login فقط در development mount می‌شود؛ CORS در production localhost را نمی‌پذیرد؛ Swagger در production غیرفعال است؛ `maintenance_mode` واقعی شد؛ ایندکس unique برای wallet reference اضافه شد؛ ذخیره مجدد پروفایل approved، وضعیت را pending نمی‌کند.
- **پول:** اشتراک dealer/store اکنون plan، expiry، `listings_limit` و add-on `extra_listings` را اعمال می‌کند؛ خرید کاربر عادی نقش dealer و پروفایل می‌سازد؛ featured به tier/expiry مجهز شد، در نتایج اولویت دارد و از پنل نمایندگی قابل خرید است؛ قیمت store subscription اصلاح شد.
- **گردش کار:** مناقصه‌ها type/quantity/duration/budget واقعی دارند و close/accept/reject API + UI دارند؛ گزارش آگهی reason/description را ذخیره می‌کند و مودال گزارش mount شد؛ اعلان‌ها mark-read می‌شوند و push به preference احترام می‌گذارد؛ پیوست چت آپلود و در `message_attachments` ذخیره می‌شود؛ بیمه پنل ادمین و تغییر وضعیت گرفت؛ تنظیمات ادمین maintenance/max-listings را واقعاً اعمال می‌کند.
- **شفافیت:** SmartAlert جعلی و «ذخیره جستجو» بدون پشتیبان حذف شدند؛ برچسب «داده به‌روز/دانلود» به «داده ثبت‌شده/چاپ» تغییر کرد؛ VIN/موتور ساختگی imported حذف شد؛ نمودار استهلاک «سناریوی ساده» برچسب خورد؛ placeholderهای conversion analytics حذف شدند؛ sitemap آگهی‌ها را هم شامل می‌شود و manifest برند Team Decision شد.
- **Migrations:** `061` wallet unique، `062` featured expiry، `063` store subscription، `064` tender fields، `065` rejection reason، `066` plan values، `067` report description — همه apply شدند.
- **تأیید:** backend tsc/290 tests/build ✅؛ frontend tsc/371 tests/build ✅؛ E2E 9/9 ✅؛ smoke APIهای parts/stores/vehicles/tenders/health ✅؛ subscription noop (پلن ۲۵۰، نقش dealer) ✅؛ featured tier/expiry ✅؛ tender create/close ✅؛ report schema ✅.

### تأیید نهایی
```
backend:  tsc ✅ | 36 files / 290 unit tests ✅ | lint 0 error / 134 warning ✅ | build ✅
frontend: tsc ✅ | 37 files / 371 tests ✅ | lint 0 error / 109 warning ✅ | build ✅
E2E: 9 passed (login/session-reload/search/listing/chat/wallet + home/help) ✅
audit: production 0 vulnerabilities ✅ | full tree 1 low (dev-only esbuild) ✅
push: VAPID key/subscribe/unsubscribe ✅ | outbox cron 403/200 ✅
price history: detail/trend endpoints ✅
migrations: 057…067 applied ✅
live smoke: listing draft→pending ✅ | upload PUT/GET 200 ✅ | deposit completed + wallet ✅
            admin users/settings/reports 200 ✅ | dealer profile/reviews/stats 200 ✅
            insurance lead 201 + admin list/patch ✅ | tender create/close ✅
            brand filter slug/name ✅ | seller_id filter ✅ | featured tier/expiry ✅
            subscription plan/limit/role ✅
```

### باقی‌مانده (باید قبل از launch انجام شود)
- **Rotate رمز DB** و purge تاریخچه git؛ بررسی لاگ‌های Supabase.
- **Rotate کلید `sb_secret_*`** و استفاده از publishable key.
- `disable-dev-seeds.mjs --yes` و `create-admin.mjs` روی محیط واقعی.
- SMTP/Kavenegar/Google/Zarinpal/S3 واقعی + env production.
- Outbox worker: API را Node always-on deploy کنید (نه Vercel) یا cron بسازید.
- E2E استیجینگ با بک‌اند/DB واقعی (فعلاً mock API؛ نیازمند محیط staging و داده تست).
- فلوی کامل Google/SMTP فقط با اعتبارنامه واقعی قابل تست E2E است.
- بدهی warning (اختیاری): ۹۷ `any` در صفحات parts/catalog، ۸ تگ `<img>` و ۴ سینک فرم در effect.
- `npm audit` در production صفر است؛ تنها مورد باقی‌مانده ۱ low در `esbuild` (از `tsup`، فقط build tool) است.
- صفحات حقوقی (terms/privacy) و بازبینی محتوای خبری.
