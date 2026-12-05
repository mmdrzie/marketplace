# اتاق تصمیم — یادداشت پیاده‌سازی

**وضعیت:** پیاده‌سازی‌شده (فرانت + بک‌اند) · آذر ۱۴۰۵

معماری و تصمیم‌ها: [`DECISION_CENTER_ARCHITECTURE.md`](./DECISION_CENTER_ARCHITECTURE.md)
پروتوتایپ طراحی: [`prototype/decision-center.html`](./prototype/decision-center.html)

---

## ۱. چه چیزی ساخته شد

### یک مسیر، چهار قابلیت

مسیر اصلی: **`/market-pulse`** — «اتاق تصمیم».

| مسیر قدیمی | رفتار جدید |
|---|---|
| `/price-estimator` | ۳۰۸ → `/market-pulse?mode=sell` |
| `/car-matchmaker` | ۳۰۸ → `/market-pulse?mode=buy` |
| `/imported/customs-calc` | ۳۰۸ → `/market-pulse?mode=import` |
| `/imported/charts` | ۳۰۸ → `/market-pulse?mode=analyze` |
| `/market-pulse` | همان صفحه‌ی یکپارچه |

صفحه‌های قدیمی حذف شده‌اند؛ ریدایرکت‌ها در `next.config.ts` ماندگارند تا هیچ لینکی ۴۰۴ نشود.

### بخش‌های صفحه

1. **خلاصه** — خودروی انتخابی، نیاز، امتیاز تطبیق.
2. **بازار** — قیمت روز، روند، حرارت دسته‌ها، توزیع قیمت، عرضه‌ی استان‌ها، فرصت‌ها.
3. **تطبیق** — نیاز، گزینه‌ها، رادار و ترکیب امتیاز.
4. **ارزش‌گذاری** — مشخصات، بازه‌ی منصفانه، نقشه‌ی آگهی‌های مشابه، تعدیل ارزش، جدول مقایسه.
5. **هزینه مالکیت** — هزینه‌ی ۵ ساله، دونات، حساسیت.
6. **واردات** — ورودی‌ها، آبشار هزینه، مقایسه با داخلی، حساسیت نرخ ارز.
7. **تصمیم** — توصیه، ماتریس، جایگزین‌ها، CTA.

ریل خلاصه‌ی چسبان در دسکتاپ و ناوبری بخش‌ها، مسیر را مشخص نگه می‌دارد. همه‌ی اعداد پول از سرور می‌آیند.

### بک‌اند

| Endpoint | کار |
|---|---|
| `GET /api/v1/decision/meta` | دسته‌ها، استان‌ها، خودروها، آگهی‌های نمونه، نسخه‌ی نرخ‌ها |
| `GET /api/v1/decision/market` | KPI، سری ماهانه، حرارت، توزیع، استان‌ها، فرصت‌ها |
| `POST /api/v1/decision/valuation` | ارزش‌گذاری مبتنی بر نمونه + تعدیل + اطمینان |
| `POST /api/v1/decision/match` | تولید کاندید و امتیاز قابل توضیح |
| `POST /api/v1/decision/imports/quote` | نرخ‌نامه‌ی نسخه‌دار، آبشار هزینه، حساسیت |
| `POST /api/v1/decision/tco` | هزینه‌ی مالکیت ۵ ساله، ماهانه، هر کیلومتر، حساسیت |

فایل‌ها:

- `backend/src/routes/decision.ts`
- `backend/src/domain/services/decision/index.ts`
- `backend/src/domain/services/decision/rules.ts`
- `backend/tests/decision-rules.test.ts`
- `backend/scripts/seed-market-demo.mjs`

### فرانت‌اند

- `nextjs-frontend/src/app/(public)/market-pulse/page.tsx` — Server Component، metadata، SSR با `API_INTERNAL_URL`.
- `nextjs-frontend/src/app/(public)/market-pulse/decision-center.css` — تم صفحه با توکن‌های سایت.
- `nextjs-frontend/src/components/decision/DecisionCenter.tsx` — پوسته و بخش‌ها.
- `nextjs-frontend/src/components/decision/Charts.tsx` — کیت نمودار (Trend, Heatmap, Histogram, BarList, Scatter, Factor, TCO, Donut, Tornado, Waterfall, Sensitivity, Matrix, Score).
- `nextjs-frontend/src/hooks/useDecisionData.ts`
- `nextjs-frontend/src/types/decision.ts`

---

## ۲. داده‌ی توسعه

دیتابیس فعال در زمان تحویل **۶ آگهی منتشرشده** و یک ماه داده داشت؛ بدون تاریخچه، نمودار روند یک نقطه می‌شد. برای دموی محلی:

```bash
cd backend
node scripts/seed-market-demo.mjs          # ۱۴۴ رکورد sold تاریخی (۱۲ ماه)
node scripts/seed-market-demo.mjs --remove # حذف کامل
```

- رکوردها `status='sold'` و `slug` با `market-demo-` هستند؛ در لیست‌های فعال عمومی ظاهر نمی‌شوند.
- endpoint بازار این رکوردها را **فقط برای سری تاریخی** استفاده می‌کند و در `coverage.demoHistory` و `warnings` اعلام می‌کند.
- این اسکریپت **در production اجرا نمی‌شود**؛ با داده‌ی واقعی، سری از آگهی‌های واقعی ساخته می‌شود.

> ارزش‌گذاری از آگهی‌های فعال و فروخته‌شده‌های واقعی (به‌جز رکوردهای دمو) استفاده می‌کند؛ تطبیق فقط روی آگهی‌های فعال است. نمونه‌ی محدود، «اطمینان کم» و هشدار نشان می‌دهد.

---

## ۲.۵. لایه‌ی داده‌ی تصمیم (تکمیل‌شده)

- **`054_decision_data.sql` + `055_fix_listing_price_trigger.sql`:** تاریخچه‌ی قیمت، قیمت فروش، نرخ‌نامه، فرض‌های TCO، متریک مدل و ویو ماهانه.
- **`listing_price_events`:** تغییر قیمت آگهی‌های فعال را ثبت می‌کند. تریگر `AFTER INSERT OR UPDATE OF price` است تا کلید خارجی درج اولیه نقض نشود.
- **`listings.sold_at` / `sold_price`:** هنگام `status='sold'` با تریگر `BEFORE` پر می‌شوند؛ seed دمو تاریخ فروش واقعی هر رکورد را حفظ می‌کند.
- **تاریخچه‌ی بازار:** آگهی‌های فعال از `listing_price_events` و آگهی‌های فروخته‌شده از `sold_at` + `sold_price` ساخته می‌شود.
- **`import_rate_cards`:** سرویس، آخرین نرخ‌نامه‌ی فعال و معتبر را می‌خواند؛ `rules.ts` فقط fallback است. `rateCard` در پاسخ برمی‌گردد.
- **`market_assumptions`:** فرض‌های TCO نسخه‌دار از DB خوانده می‌شوند؛ fallback داخلی حفظ شده است.
- **`vehicle_model_metrics`:** مصرف سوخت، قابلیت اطمینان، قطعات، ارزش فروش و ایمنی. `match` در صورت وجود رکورد، امتیاز را تعدیل و دلیل اضافه می‌کند؛ `tco` هم مصرف سوخت مدل را جایگزین فرض پیش‌فرض می‌کند.
- **`market_monthly`:** ویو مادیالایز ماهانه ساخته و با seed refresh می‌شود؛ برای گزارش‌های سنگین/کش آینده آماده است.

---

## ۳. محدودیت‌های واقعی (صادقانه)

1. **کمبود نمونه‌ی فعال:** ۶ آگهی، یک نمونه برای ۲۰۷؛ ارزش‌گذاری با اطمینان کم و بازه‌ی محافظه‌کارانه است.
2. **داده‌ی معامله‌ی واقعی هنوز کم است:** ساختار `sold_at/sold_price` و تاریخچه‌ی قیمت آماده است، اما در این محیط فقط فروش‌های دمو وجود دارد. برای اطمینان بالا باید فلوی بستن آگهی، `sold_price` واقعی را بنویسد.
3. **نرخ‌نامه‌ی گمرکی** اکنون در جدول `import_rate_cards` است و از DB خوانده می‌شود، اما پنل ادمین ندارد و مقادیر همچنان برآورد داخلی است. منبع و disclaimer نمایش داده می‌شود.
4. **متریک‌های مدل** جدول و مسیر محاسباتی دارند، اما در این محیط خالی‌اند؛ تا ورود داده‌ی منبع‌دار، امتیاز تطبیق از بودجه، ارزش، سال/کارکرد، عرضه و اولویت ساخته می‌شود.
5. **CORS:** دامنه‌ی production باید در `FRONTEND_ORIGINS` بک‌اند باشد؛ در تست محلی، `localhost:3000` مجاز است.
6. **`/imported`** (بازارگاه وارداتی) و `/imported/[id]` جدا مانده‌اند؛ فقط ماشین‌حساب و داشبورد واردات ادغام شدند.

---

## ۴. گیت‌های اجراشده

- `backend`: `tsc --noEmit` ✓، `tsup` build ✓، ۸ تست rules/quote/tco/rate-card ✓.
- `frontend`: `tsc --noEmit` ✓، eslint فایل‌های جدید ✓، `next build` ✓.
- مهاجرت `054` و اصلاح تریگر با `055` روی دیتابیس توسعه اعمال شد؛ seed دمو بدون خطا اجرا شد.
- ریدایرکت‌های ۳۰۸ تست شدند.
- SSR صفحه شامل داده‌ی اولیه (۲۰۷ و ۶ آگهی) تست شد.
- تعامل‌های اصلی (تغییر خودرو، بودجه، نرخ ارز، TCO) تست شدند.
- نوار زمینه/بخش‌ها دیگر sticky نیست و با اسکرول جابه‌جا نمی‌شود.

---

## ۵. قدم‌های بعدی

1. پنل ادمین برای `import_rate_cards`، `market_assumptions` و `vehicle_model_metrics` (با منبع و تاریخ اعتبار).
2. زمان‌بندی refresh شبانه‌ی `market_monthly` و پایش حجم/تازگی داده.
3. اتصال فلوی بستن آگهی به `sold_price` واقعی و ثبت معامله‌های واقعی به‌جای/در کنار seed دمو.
4. تکمیل URL state برای سال/کارکرد/وضعیت/فرض‌های واردات (اکنون حالت، خودرو، بودجه، بدنه، سوخت، گیربکس، دسته و بازه در URL هستند).
5. افزودن E2E Playwright برای سه جریان خرید/فروش/واردات و تست بصری.
6. تعریف SLA کیفیت داده برای متریک مدل و هشدار وقتی نمونه‌ی هر مدل کم است.
