# LAUNCH TASKS — کارهای باقی‌مانده تا پروداکشن

> این فایل مرجع زنده است. هر آیتم یا توسط انسان (H) یا توسط کد (C) انجام می‌شود.
> آخرین به‌روزرسانی: ۱۴ دسامبر ۲۰۲۶

## H — فقط با دسترسی/تصمیم انسان

- [ ] **Rotate رمز دیتابیس Supabase** (رمز قبلی در تاریخچه git عمومی بوده).
- [ ] Purge تاریخچه git با `git filter-repo`/BFG و force-push.
- [ ] بررسی لاگ‌های Supabase برای دسترسی مشکوک.
- [ ] **Rotate کلید `sb_secret_*` Supabase**؛ فقط publishable/anon در کلاینت.
- [ ] ساخت ادمین واقعی:
      `ADMIN_EMAIL=... ADMIN_PASSWORD='...' node backend/scripts/create-admin.mjs`
- [ ] اجرای `node backend/scripts/disable-dev-seeds.mjs --yes` روی محیط واقعی.
- [ ] تنظیم SMTP واقعی (`EMAIL_PROVIDER=smtp` + `SMTP_*` + `EMAIL_FROM`).
- [ ] تنظیم Kavenegar یا provider پیامک (`SMS_PROVIDER=kavenegar` + `KAVENEGAR_*`).
- [ ] Google OAuth production: `GOOGLE_CLIENT_ID/SECRET` + redirect `https://api.<domain>/api/v1/auth/google/callback`.
- [ ] Zarinpal: `PAYMENT_PROVIDER=zarinpal` + `ZARINPAL_MERCHANT_ID` + callback `https://api.<domain>/api/v1/payments/verify`.
- [ ] S3/Supabase Storage: `STORAGE_PROVIDER=s3` + `S3_*` + bucket public + CORS.
- [ ] STT sidecar: deploy `voice-stt/` و ست کردن `STT_SERVICE_URL` + `STT_SHARED_SECRET`.
- [ ] `JWT_SECRET` حداقل ۶۴ کاراکتر در production.
- [ ] `FRONTEND_URL`, `NEXT_PUBLIC_SITE_URL`, `API_INTERNAL_URL`, `NEXT_PUBLIC_API_URL` روی دامنه واقعی.
- [ ] Backup/PITR و error tracking (Sentry یا معادل).
- [ ] بازبینی حقوقی متن `terms`/`privacy` و دریافت e-namad.
- [ ] تصمیم درباره پرداخت/اشتراک: اگر آماده نیست، feature flag آن را خاموش کنید.
- [ ] بازبینی محتوای خبری seed و حذف خبرهای نمونه.

## C — کد/پیکربندی (فاز بعد)

- [x] CI سبز: typecheck script فرانت، lint قابل‌قبول (warnings مجاز)، Playwright webServer.
- [x] جدا کردن integration testها از DB اصلی + guard برای DB غیرلوکال.
- [x] صفحات `terms` و `privacy` + لینک در فوتر.
- [x] `store/orders`: مدل داده + API + UI.
- [x] `listings/[slug]/health`: API سرویس‌لاگ واقعی به‌جای localStorage.
- [x] نمودار تاریخچه قیمت `imported` با داده واقعی `listing_price_events`.
- [x] Push notification واقعی با VAPID.
- [x] Outbox worker روی Vercel: cron endpoint (`/api/v1/cron/outbox`).
- [x] بازبینی لینت‌های قدیمی: backend از ۳۵۸ به ۱۲۸ warning (۳۲۸ مورد R6 به لایه‌های repository/infrastructure محدود شد؛ بدون error)، frontend از ۱۳۶ به ۱۰۹ warning (۰ error). بدهی باقی‌مانده: `no-explicit-any` (۹۷، عمدتاً صفحات ادمین parts/catalog)، `<img>` (۸، تصاویر کاربر)، و ۴ سینک فرم در effect.
- [x] E2E مسیرهای auth/listing/search/chat/wallet (mock API) + تست رگرسیون بازیابی نشست بعد از reload کامل.
- [x] مستندسازی env production و runbook (`docs/PRODUCTION_RUNBOOK.md`).
- [x] بررسی `npm audit`: وابستگی‌های production صفر آسیب‌پذیری؛ کل درخت فقط ۱ low در ابزار dev (`esbuild` از `tsup`).
- [x] ارتقای وابستگی‌های امنیتی: Next 16.5.1، zod 4.6.7، hono 4.13.26، `@hono/zod-validator` 0.9.1، nodemailer 10.6.7، isomorphic-dompurify 4.10.0، axios 1.22.0، typescript-eslint 8.75.0، vitest 4.1.12.
- [x] رفع باگ بازیابی نشست در build پروداکشن (TDZ در چرخه import `authStore` ↔ `lib/api` هنگام refresh بعد از reload).

## وضعیت تأییدشده فعلی

- Backend: tsc ✅ / 290 unit tests ✅ (integration جدا شد) / build ✅ / lint 0 error، ۱۳۴ warning ✅
- Frontend: tsc ✅ / 371 tests ✅ / build ✅ / lint 0 error، ۱۰۹ warning ✅
- E2E: 9 passed (login/session-reload/search/listing/chat/wallet + home/help) ✅
- `npm audit --omit=dev`: 0 vulnerabilities ✅ / کل درخت: ۱ low (dev-only) ✅
- فاز ۷: create-admin، role guards، SSR، favorites، parts/vehicles routes، upload PDF، listing primary_image/edit، chat CTA، notification prefs، filters، security ACLها ✅
- فاز ۸: reset token یک‌بارمصرف، تغییر ایمیل با رمز، حذف legacy register، maintenance mode، اشتراک dealer/store + limits/add-ons، featured tier/expiry/ranking، tender close/accept، insurance admin، report reason، notification mark-read/push prefs، chat attachments، sitemap/manifest ✅
- `disable-dev-seeds.mjs --yes` روی DB فعلی اجرا شد (۱۳ حساب seed/test معلق) ✅
- Migrations 057…067 ✅
- Smoke: listing publish ✅ / upload ✅ / deposit ✅ / admin ✅ / dealer ✅ / insurance ✅ / tenders ✅ / store order ✅ / health ✅
- Push: VAPID public key ✅ / subscribe-unsubscribe ✅
- Outbox cron: unauthorized 403 ✅ / authorized 200 ✅
- Price history: listing detail + imported trend ✅
