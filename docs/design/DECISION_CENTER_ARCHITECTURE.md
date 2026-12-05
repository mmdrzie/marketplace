# اتاق تصمیم — معماری ادغام «نبض بازار»، «تخمین قیمت»، «مشاور خرید» و «ماشین‌حساب واردات»

> **وضعیت:** پیاده‌سازی شد. مسیر اصلی `/market-pulse` است؛ سه مسیر قدیمی با ۳۰۸ هدایت می‌شوند. یادداشت پیاده‌سازی: [`DECISION_CENTER_IMPLEMENTATION.md`](./DECISION_CENTER_IMPLEMENTATION.md).

**سند مهندسی + پروتوتایپ** · آذر ۱۴۰۵

**پروتوتایپ:** [`prototype/decision-center.html`](./prototype/decision-center.html)
**اسکرین‌شات‌ها:** `screenshots/decision-center-desktop-light.png` · `...-desktop-dark.png` · `...-mobile-light.png` · `...-market.png` · `...-valuation.png` · `...-import.png` · `...-decision.png`

> این سند جایگزین رویکرد جزیره‌ای `MARKET_PULSE_REDESIGN.md` است. صفحه‌ی «نبض بازار» دیگر یک داشبورد جدا نیست؛ **پوسته‌ی یک محصول تصمیم‌گیری** است.

---

## ۱. خلاصه‌ی تصمیم

بهترین مهندسی این است که چهار صفحه را «کنار هم» نگذاریم؛ **یک موتور تصمیم مشترک** بسازیم و چهار قابلیت را روی یک بستر واحد سوار کنیم:

1. **بازار** — گزارش واقعی عرضه و قیمت.
2. **تطبیق** — پیشنهاد خودرو بر اساس نیاز، با امتیاز قابل توضیح.
3. **ارزش‌گذاری** — بازه‌ی منصفانه بر اساس آگهی‌های مشابه.
4. **واردات** — هزینه‌ی تمام‌شده تا پلاک + مقایسه با بازار داخلی.

این چهار قابلیت **یک زمینه‌ی مشترک** دارند: خودرو، بودجه، استان، سال، کارکرد و اولویت‌ها. بنابراین معماری درست:

- یک **`DecisionContext`** مشترک (خودرو + نیاز + فرض‌ها)
- یک **موتور سرویس‌سمت** (`market`, `valuation`, `match`, `import`, `tco`)
- یک **صفحه‌ی گزارش** با بخش‌های لنگرشده و یک **ریل خلاصه‌ی چسبان**
- یک **کیت نمودار مشترک** با ۱۰–۱۲ نمودار، نه نمودارهای یک‌بارمصرف
- **محاسبه‌ی پول در سرور**؛ فرانت فقط نمایش می‌دهد
- **نرخ‌نامه و فرض‌های نسخه‌دار**؛ هیچ نرخی در کد فرانت هاردکد نمی‌شود

پیشنهاد مسیر: `/market-pulse` به‌عنوان مسیر اصلی «اتاق تصمیم» حفظ شود و سه مسیر قدیمی با ۳۰۸ به آن هدایت شوند. (گزینه‌ی `/decision` هم ممکن است؛ اما حفظ مسیر فعلی ریسک SEO و لینک‌های موجود را کم می‌کند.)

---

## ۲. نقد ابزارهای فعلی (چرا ادغام لازم است)

| صفحه | وضعیت فعلی | مشکل اصلی |
|---|---|---|
| `/market-pulse` | داده‌ی ساختگی `BASE_PRICES` / `PRICE_SHAPE` | نه API، نه منبع، نه بازه، نه استان |
| `/price-estimator` | `estimatePrice` با قیمت پایه‌ی هاردکد + ±۱۰٪ | 「هزاران آگهی」 ادعا می‌کند، اما هیچ آگهی‌ای را نمی‌بیند |
| `/car-matchmaker` | ۱۰ خودروی هاردکد با `includes` روی رشته | امتیاز تطبیق، قابل توضیح و قابل اتکا نیست |
| `/imported/customs-calc` | نرخ ۴۰٪، VAT ۱۰٪، سود ۲۰٪ در کد | نرخ‌نامه‌ی نسخه‌دار، منبع و حساسیت ندارد |
| `/imported/charts` | همه‌ی آرایه‌ها خالی‌اند | داشبورد بدون داده |

نکته‌ی مهم: دیتابیس فعلی فقط **۶ آگهی منتشرشده** دارد، همه در یک ماه، **۰ فروش**، بدون تاریخچه‌ی قیمت. پس «ادغام» نباید داده‌ی ساختگی را بیشتر پنهان کند؛ باید **قرارداد واقعی + حالت کمبود داده** بسازد.

---

## ۳. معماری محصول

### ۳.۱. حالت‌ها

```
mode = buy | sell | import | analyze
```

| حالت | جریان | خروجی |
|---|---|---|
| خرید | نیاز → گزینه‌ها → تحلیل → تصمیم | «بخر / صبر کن / چانه بزن» |
| فروش | خودرو → ارزش‌گذاری → بازار → تصمیم | قیمت پیشنهادی و زمان‌بندی |
| واردات | خودرو/مبدأ → هزینه تا پلاک → مقایسه → تصمیم | «وارد کن / داخلی بخر» |
| تحلیل | فقط بازار | گزارش بازار |

### ۳.۲. مرحله‌ها

```
۱. نیاز / خودرو
۲. گزینه‌ها
۳. تحلیل
۴. تصمیم
```

مرحله‌ی ۳ به بخش‌های لنگرشده تقسیم می‌شود:

```
بازار → تطبیق → ارزش‌گذاری → هزینه مالکیت → واردات → تصمیم
```

### ۳.۳. بلوپرینت

```
هدر سایت + breadcrumb
هیرو: «از بازار تا تصمیم» + وضعیت داده + منبع/نسخه
انتخاب حالت (خرید / فروش / واردات)
نوار زمینه‌ی چسبان: بودجه · استان · نرخ ارز · خودروی انتخابی · ویرایش نیاز
ناوبری بخش‌ها (چسبان، افقی در موبایل)
┌──────────────────────────────────────────────┬─────────────────────┐
│ بخش‌ها                                         │ ریل خلاصه‌ی چسبان    │
│ ۰۰ خلاصه: خودرو + نیاز + امتیاز                 │ خودرو، امتیاز       │
│ ۰۱ بازار: KPI + روند + حرارت + توزیع + استان‌ها │ قیمت/ارزش/اختلاف    │
│ ۰۲ تطبیق: گزینه‌ها + رادار + ترکیب امتیاز        │ هزینه ماهانه        │
│ ۰۳ ارزش: بازه + نقشه + تعدیل + استهلاک          │ واردات تا پلاک      │
│ ۰۴ هزینه: انباشته + دونات + حساسیت              │ تصمیم + CTA         │
│ ۰۵ واردات: فرم + آبشار + مقایسه + حساسیت         │                     │
│ ۰۶ تصمیم: توصیه + ماتریس + جایگزین‌ها            │                     │
└──────────────────────────────────────────────┴─────────────────────┘
```

### ۳.۴. قواعد تجربه

- **همه‌چیز قابل اشتراک:** حالت، خودرو، بودجه، استان و فرض‌ها در URL.
- **بدون فیلد اجباری:** هر بخش می‌تواند با داده‌ی ناقص رندر شود و «داده کافی نیست» بدهد.
- **بدون ادعای قطعیت:** هر عدد `sampleSize`، `confidence` و `source` دارد.
- **بدون نرخ جادویی:** نرخ‌نامه‌ی گمرکی نسخه و تاریخ دارد.
- **موبایل اول:** جدول‌ها به ردیف، نمودارها با عرض واقعی، فیلتر چسبان.

---

## ۴. مدل دامنه

```ts
type DecisionMode = 'buy' | 'sell' | 'import' | 'analyze';
type Condition = 'excellent' | 'good' | 'fair' | 'needs_work';

interface VehicleProfile {
  categorySlug: string;          // e.g. sedan
  brandId?: number;
  modelId?: number;
  variantId?: number;
  year?: number;                 // 1402
  mileage?: number;
  condition?: Condition;
  fuel?: string;
  transmission?: 'auto' | 'manual';
  provinceSlug?: string;
  color?: string;
  painted?: boolean;
  serviceHistory?: boolean;
}

interface BuyerNeed {
  budgetToman: number;
  usage: 'city' | 'family' | 'road' | 'work' | 'offroad';
  bodyTypes: string[];           // from real categories
  fuels: string[];
  transmission?: 'auto' | 'manual';
  priorities: Array<'economy' | 'safety' | 'space' | 'power' | 'comfort' | 'resale' | 'running_cost'>;
  provinceSlug?: string;
}

interface ImportScenario {
  basePriceUsd: number;
  exchangeRateToman: number;
  engineCc: number;
  fuel: string;
  isNew: boolean;
  importType: 'tarh_novin' | 'north' | 'freezone';
  originCountry: string;
  modelYear: number;
}

interface DecisionContext {
  mode: DecisionMode;
  profile: VehicleProfile;
  need: BuyerNeed;
  importScenario: ImportScenario;
  assumptions: TcoAssumptions;
}
```

اصل: **Context یک object است، نه ۴ فرم مستقل.** هر تغییری در آن، بخش‌های وابسته را با debounce بازمحاسبه می‌کند.

---

## ۵. قراردادهای API

همه‌ی پاسخ‌ها `success/data`، `generatedAt`، `cacheFor`، `coverage` و `warnings` دارند.

### ۵.۱. بازار

`GET /api/v1/market/overview?category=<slug>&province=<slug>&range=12`

```json
{
  "generatedAt": "2026-12-05T14:32:00Z",
  "cacheFor": 300,
  "scope": { "category": "sedan", "province": null, "range": 12 },
  "coverage": {
    "publishedListings": 1248,
    "monthsWithData": 12,
    "minSamplePerPoint": 5,
    "sufficient": true
  },
  "kpis": {
    "avgPrice": 4200000000,
    "medianPrice": 3950000000,
    "change30d": 5.9,
    "activeListings": 1248,
    "new7d": 84
  },
  "series": [
    { "month": "2025-12", "label": "آذر ۱۴۰۴", "count": 71, "avgPrice": 3310000000, "medianPrice": 3200000000 }
  ],
  "heatmap": [
    { "category": "sedan", "name": "سدان", "changes": [-1.2, 2.1, 3.4, 2.8, 4.1, 5.9] }
  ],
  "distribution": [
    { "from": 3000000000, "to": 4000000000, "count": 212, "share": 17 }
  ],
  "provinces": [
    { "slug": "tehran", "name": "تهران", "count": 430, "share": 34.5 }
  ]
}
```

- کش ۵ دقیقه، `stale-while-revalidate`.
- فیلتر دسته **بازگشتی** (ریشه + فرزندان)؛ `/listings` فعلی فقط slug دقیق را می‌فهمد.
- استان با `province=<slug>`، نه `province_id`.
- `coverage.sufficient=false` → UI «داده کافی نیست» + پیشرفت پوشش.

### ۵.۲. ارزش‌گذاری

`POST /api/v1/valuations`

```json
{
  "profile": { "modelId": 4861, "year": 1402, "mileage": 28500, "condition": "good", "painted": false, "serviceHistory": true, "provinceSlug": "tehran" }
}
```

```json
{
  "method": "comparables",
  "confidence": "medium",
  "sampleSize": 6,
  "fairValue": 4620000000,
  "p25": 4300000000,
  "p75": 5000000000,
  "askingPrice": 4850000000,
  "gapPct": 5.0,
  "adjustments": [
    { "factor": "mileage", "delta": 120000000, "reason": "کارکرد کمتر از میانه" },
    { "factor": "paint", "delta": -50000000, "reason": "رنگ‌شدگی" }
  ],
  "comparables": [],
  "fallback": null
}
```

قاعده: اگر نمونه < ۵ باشد، `method: "model_fallback"`, `confidence: "low"` و متن «برآورد مدل، نه بازار» برگردد.

### ۵.۳. تطبیق

`POST /api/v1/match`

```json
{
  "need": { "budgetToman": 5000000000, "usage": "family", "bodyTypes": ["sedan", "suv"], "fuels": ["gasoline"], "transmission": "auto", "priorities": ["resale", "running_cost"], "provinceSlug": "tehran" }
}
```

```json
{
  "candidates": [
    {
      "modelId": 4861,
      "title": "پژو ۲۰۷ پانوراما",
      "priceRange": { "min": 4300000000, "median": 4850000000, "max": 5220000000 },
      "score": 81,
      "scoreBreakdown": { "budget": 92, "value": 64, "runningCost": 82, "reliability": 80, "availability": 70, "priorities": 90 },
      "reasons": ["..."],
      "tradeoffs": ["..."],
      "confidence": "medium",
      "listingCount": 12,
      "sampleListing": {}
    }
  ]
}
```

وزن‌ها (قابل تنظیم در سرور):

```
بودجه 30٪ · ارزش بازار 20٪ · هزینه نگهداری 15٪ · اطمینان/کیفیت 15٪ · عرضه 10٪ · اولویت کاربر 10٪
```

### ۵.۴. واردات

`POST /api/v1/imports/quote`

```json
{
  "basePriceUsd": 40000,
  "exchangeRateToman": 68000,
  "engineCc": 2000,
  "fuel": "gasoline",
  "isNew": true,
  "importType": "tarh_novin",
  "originCountry": "Germany"
}
```

```json
{
  "rateCard": { "version": "3", "effectiveFrom": "2026-11-01", "source": "..." },
  "lines": [
    { "key": "cif", "label": "CIF", "amount": 2720000000 },
    { "key": "duty", "label": "تعرفه گمرکی", "amount": 1088000000, "rate": 0.40 },
    { "key": "vat", "label": "مالیات ارزش افزوده", "amount": 380800000, "rate": 0.10 },
    { "key": "clearance", "label": "ترخیص و خدمات", "amount": 80000000 },
    { "key": "transport", "label": "حمل و بیمه", "amount": 50000000 },
    { "key": "profit", "label": "سود بازرگانی", "amount": 544000000, "rate": 0.20 }
  ],
  "total": 4860000000,
  "effectiveRate": 0.54,
  "multiplier": 1,
  "sensitivity": {
    "exchangeRate": [{ "rate": 56000, "total": 4100000000 }],
    "duty": [{ "pp": -5, "total": 4620000000 }]
  },
  "disclaimer": "برآورد است؛ نرخ‌نامه رسمی و شرایط روز ملاک است."
}
```

### ۵.۵. هزینه مالکیت

`POST /api/v1/tco`

```json
{
  "priceToman": 4850000000,
  "modelId": 4861,
  "annualKm": 20000,
  "fuelPriceToman": 60000,
  "insuranceRate": 0.02,
  "years": 5
}
```

```json
{
  "assumptionsVersion": "1405-09",
  "years": [
    { "year": 1, "depreciation": 450000000, "fuel": 16000000, "insurance": 100000000, "maintenance": 50000000, "taxes": 10000000, "residual": 4400000000 }
  ],
  "totalCost": 2764000000,
  "monthly": 46100000,
  "perKm": 27640,
  "residualPct": 55,
  "sensitivity": []
}
```

### ۵.۶. نرخ‌ها و فرض‌ها

- `GET /api/v1/rates/import` → فقط متادیتا/نسخه (محاسبه در quote).
- `GET /api/v1/assumptions/tco` → نسخه و منابع.
- هیچ نرخی در فرانت هاردکد نمی‌شود؛ حتی VAT و سود بازرگانی.

---

## ۶. الگوریتم‌ها

### ۶.۱. بازار

- `date_trunc('month', COALESCE(published_at, created_at))` + `percentile_cont(0.5)`.
- هر ماه = **کوهورت آگهی‌های منتشرشده در آن ماه**؛ برچسب صریح: «میانگین قیمت درخواستی»، نه «قیمت معامله».
- حذف `price=0`، `price_type` در پاسخ، حداقل ۵ آگهی در هر نقطه.
- `change30d` = میانگین ۳۰ روز اخیر در برابر ۳۰ روز قبل؛ اگر نمونه کم بود `null`.
- `heatmap` = درصد تغییر ماهانه‌ی هر دسته.
- `distribution` = بازه‌های قیمتی با `width_bucket`.

### ۶.۲. ارزش‌گذاری

1. فیلتر: همان مدل/نسل، سال ±۱، کارکرد ±۲۰k، استان (اگر نمونه کافی)، `published`, `price>0`.
2. حذف outlier با IQR 1.5.
3. `p25/p50/p75` با `percentile_cont`.
4. تعدیل‌ها:
   - کارکرد: `−(mileage − medianMileage) × pricePerKm`
   - سال: ضریب مدل/نسل
   - وضعیت: ±٪
   - رنگ‌شدگی: −۳ تا −۸٪
   - سرویس: +۲ تا +۵٪
5. `confidence` = f(sampleSize, IQR/median).
6. اگر نمونه < ۵: `model_fallback` با منحنی استهلاک و برچسب «برآورد مدل».

### ۶.۳. تطبیق

1. **تولید کاندید**: گروه‌بندی آگهی‌های فعال بر اساس `vehicle_model_id`، سال؛ حداقل ۱ آگهی.
2. **فیلتر سخت**: بودجه (با ۸٪ کشش)، بدنه، سوخت، گیربکس، استان.
3. **امتیاز**:
   - `budgetFit = 100 × clamp(1 − |median − budget| / budget)`
   - `value = 100 × (1 − percentile(median price))` (ارزان‌تر بهتر)
   - `runningCost` از مصرف سوخت/بیمه/قطعات
   - `reliability` از امتیاز مدل/سال
   - `availability` از تعداد و توزیع استان
   - `priority` از وزن کاربر
4. **جریمه‌ها**: کارکرد بالا، تصادف/رنگ، وارداتی بدون قطعات.
5. **خروجی توضیح‌پذیر**: `reasons`, `tradeoffs`, `confidence`.

> جدول `vehicle_model_metrics` ساخته شده و سرویس تطبیق/ TCO در صورت وجود رکورد از آن استفاده می‌کند: مصرف سوخت، قابلیت اطمینان، شاخص قطعات، ارزش فروش و ایمنی. تا وقتی رکورد منبع‌دار وارد نشود، امتیاز از سال/کارکرد و بودجه ساخته می‌شود تا «دقیق‌نما» نباشد.

### ۶.۴. واردات

- نرخ‌نامه‌ی نسخه‌دار در `import_rate_cards`: بازه‌ی cc، سوخت، نو/کارکرده، نوع واردات، ضریب منطقه آزاد/شمال، هزینه‌های ثابت.
- فرمول: `CIF → duty → VAT → clearance → transport → profit → total`.
- `effectiveRate` شفاف.
- حساسیت: نرخ ارز ±۱۰٪، تعرفه ±۵pp.
- **همه‌ی محاسبات در سرور**؛ فرانت فقط ورودی/خروجی.
- برچسب: «برآورد؛ نرخ‌نامه‌ی رسمی ملاک است».

### ۶.۵. هزینه مالکیت

- استهلاک از منحنی مدل/بازار.
- سوخت از مصرف مدل × کیلومتر سالانه × قیمت سوخت.
- بیمه/نگهداری/عوارض از `market_assumptions` نسخه‌دار.
- خروجی: هزینه‌ی سالانه، ماهانه، هر کیلومتر، ارزش باقیمانده، حساسیت.

---

## ۷. داده و مهاجرت‌ها

### ۷.۱. جداول جدید

```sql
CREATE TABLE listing_price_events (
  id BIGSERIAL PRIMARY KEY,
  listing_id BIGINT NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  price BIGINT NOT NULL,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reason TEXT
);

ALTER TABLE listings
  ADD COLUMN sold_at TIMESTAMPTZ,
  ADD COLUMN sold_price BIGINT;

CREATE TABLE import_rate_cards (
  id BIGSERIAL PRIMARY KEY,
  version TEXT NOT NULL,
  effective_from DATE NOT NULL,
  effective_to DATE,
  duty_rate NUMERIC(6,4) NOT NULL,
  vat_rate NUMERIC(6,4) NOT NULL,
  clearance_fixed BIGINT NOT NULL,
  transport_fixed BIGINT NOT NULL,
  commercial_profit_rate NUMERIC(6,4) NOT NULL,
  freezone_multiplier NUMERIC(5,3) DEFAULT 0.70,
  north_multiplier NUMERIC(5,3) DEFAULT 1.15,
  source_url TEXT,
  notes TEXT
);

CREATE TABLE vehicle_model_metrics (
  model_id BIGINT PRIMARY KEY REFERENCES vehicle_models(id) ON DELETE CASCADE,
  fuel_l_100km NUMERIC(5,2),
  reliability_score SMALLINT,
  parts_index SMALLINT,
  resale_index SMALLINT,
  safety_score SMALLINT,
  source TEXT,
  effective_from DATE
);

CREATE TABLE market_assumptions (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL,
  version TEXT NOT NULL,
  effective_from DATE NOT NULL
);
```

### ۷.۲. ویو مادیالایز

```sql
CREATE MATERIALIZED VIEW market_monthly AS
SELECT
  date_trunc('month', COALESCE(l.published_at, l.created_at)) AS month,
  c.parent_id AS root_category_id,
  l.province_id,
  count(*)::int AS count,
  avg(NULLIF(l.price,0))::bigint AS avg_price,
  percentile_cont(0.5) WITHIN GROUP (ORDER BY l.price)::bigint AS median_price
FROM listings l
JOIN categories c ON c.id = l.category_id
WHERE l.status = 'published' AND l.deleted_at IS NULL AND l.price > 0
GROUP BY 1,2,3;
```

- ایندکس یکتا روی `(month, category_id, province_id)`.
- `REFRESH MATERIALIZED VIEW CONCURRENTLY` در seed و مسیر داده اجرا می‌شود؛ زمان‌بندی شبانه در production باقی است.
- تاریخچه‌ی بازار اکنون از `listing_price_events` برای آگهی‌های فعال و `sold_at/sold_price` برای فروخته‌شده‌ها ساخته می‌شود؛ ویو ماهانه برای گزارش‌های سنگین/کش آینده نگه داشته شده است.

### ۷.۳. داده‌ی توسعه

- ۱۵۰–۳۰۰ آگهی **sold** با `published_at` پخش‌شده در ۱۲ ماه، با `slug` شروع‌شده از `market-demo-`.
- چون `status='sold'` است، در لیست‌های فعال ظاهر نمی‌شود؛ اما سری تاریخی را پر می‌کند.
- اسکریپت `seed-market-demo.mjs` با `--remove`؛ گیت‌شده با `MARKET_DEMO=1`.
- داده‌ی واقعی آلوده نشود.

### ۷.۴. نکات DB موجود

- `price` از `pg` به‌صورت **string** برمی‌گردد؛ در سرویس `Number()` شود.
- `/stats/public` counters را **تودرتو** برمی‌گرداند (`counters.activeListings`)؛ مصرف‌کننده‌ی جدید از `counters` بخواند.
- `/listings` پارامتر `province` را می‌فهمد، نه `province_id`؛ `category` دقیق است و بازگشتی نیست.
- `FEATURES.importedVehicles` را برای حالت واردات respect کن.
- ۴ آگهی از ۶ آگهی دمو به مدل fallback چری وصل‌اند؛ برای تحلیل برند/مدل قابل اتکا نیست.

---

## ۸. فرانت‌اند

### ۸.۱. ساختار

```
src/app/(public)/market-pulse/
  page.tsx                 // Server Component: metadata + initial fetch
  DecisionCenter.tsx       // Client shell (island)
src/components/decision/
  DecisionShell.tsx
  ModeSwitcher.tsx
  ContextBar.tsx
  SectionNav.tsx
  NeedPanel.tsx
  CandidateRail.tsx
  sections/MarketSection.tsx
  sections/MatchSection.tsx
  sections/ValuationSection.tsx
  sections/TcoSection.tsx
  sections/ImportSection.tsx
  sections/DecisionSection.tsx
  SummaryRail.tsx
  charts/
    ChartCard.tsx
    LineChart.tsx
    Heatmap.tsx
    Histogram.tsx
    BarList.tsx
    RadarChart.tsx          // reuse/extend compare/RadarChart
    ScatterChart.tsx
    FactorChart.tsx
    DepreciationChart.tsx   // extend compare/PriceDepreciationChart
    StackedBarChart.tsx
    DonutChart.tsx
    TornadoChart.tsx
    WaterfallChart.tsx
    SensitivityChart.tsx
    DecisionMatrix.tsx
src/hooks/useMarketOverview.ts
src/hooks/useValuation.ts
src/hooks/useMatch.ts
src/hooks/useImportQuote.ts
src/hooks/useTco.ts
src/types/decision.ts
```

### ۸.۲. State

- Server Component `searchParams` را می‌خواند و market/initial profile را parallel fetch می‌کند.
- Client `DecisionProvider`:
  - `mode`, `profile`, `need`, `importScenario`, `assumptions`
  - local state برای اسلایدرها، URL برای commit.
- `useSearchParams` + `router.replace(..., { scroll:false })` با debounce 300ms.
- `sessionStorage` برای بازگشت از صفحه‌ی آگهی.
- TanStack Query:
  - `['market', category, province, range]`
  - `['valuation', profileHash]`
  - `['match', needHash]`
  - `['import-quote', scenarioHash]`
  - `['tco', profileHash, assumptionsHash]`
- `staleTime`: market 5m، valuation/match 2m، quote 10m (تا نرخ عوض شود).

### ۸.۳. طراحی

- **همان تم سایت**: `bg-background`، `glass` / `glass-strong`، `rounded-3xl`، `primary`، `amber`، `success`، `destructive`، `border-subtle`، هاله‌ی محیطی.
- **بدون رنگین‌کمان**: حداکثر ۴ رنگ داده‌ای؛ تغییرات فقط `success`/`destructive`.
- **تایپوگرافی فارسی**: بدون `uppercase`/`tracking-tighter` روی متن فارسی؛ اعداد `tabular-nums`؛ برچسب‌ها ۱۱–۱۳px.
- **کارت نمودار استاندارد**: عنوان، زیرعنوان، منبع، بازه، legend، tooltip.
- **ریل چسبان** در دسکتاپ؛ در موبایل بالای گزارش.
- **موبایل**: نمودار با عرض واقعی (`ResizeObserver`)، جدول‌های فشرده، نوار بخش‌ها افقی.

### ۸.۴. SEO

- Server-render hero، KPI، جدول و متن متدولوژی.
- metadata: title/description/canonical/OG.
- JSON-LD `WebApplication` برای ابزار تصمیم.
- redirects دائمی مسیرهای قدیمی.

### ۸.۵. عملکرد

- market SSR + cache؛ نمودارها SVG سبک؛ بدون کتابخانه‌ی چارت.
- نمودارهای زیر fold با `dynamic()` و `ssr:false` (اختیاری).
- حداکثر ۲۴ نقطه در سری؛ داون‌سمپل در سرور.
- بودجه: LCP < 2.5s، INP < 200ms، CLS < 0.1.
- `prefers-reduced-motion` برای انیمیشن‌ها.

### ۸.۶. دسترس‌پذیری

- `role="tablist"` + `aria-selected` برای حالت/بازه.
- هر نمودار `aria-label` + جدول متنی جایگزین.
- کنتراست AA؛ متن‌های ریز حداقل ۱۱px.
- فوکوس قابل مشاهده؛ ناوبری کیبورد.
- `aria-live` برای به‌روزرسانی قیمت.

---

## ۹. مهاجرت مسیرها و ناوبری

| مسیر قدیمی | مقصد |
|---|---|
| `/price-estimator` | `/market-pulse?mode=sell` |
| `/car-matchmaker` | `/market-pulse?mode=buy` |
| `/imported/customs-calc` | `/market-pulse?mode=import` |
| `/market-pulse` | همان (canonical) |

- در `next.config.ts` با `permanent: true` (۳۰۸). اگر پارامترهای قدیمی لازم است، یک server page کوچک redirect کند.
- ناوبری:
  - در `(public)/layout.tsx`، `Footer.tsx`، `Sidebar.tsx`: یک لینک «اتاق تصمیم» به‌جای سه لینک تکراری.
  - لینک «واردات» برای بازارگاه وارداتی حفظ شود؛ فقط `customs-calc` ادغام شود.
  - `/imported` و `/imported/charts` می‌توانند بمانند یا بعداً به بخش واردات اتاق تصمیم لینک شوند.

---

## ۱۰. تست و پایش

### تست

- **Unit**: valuation (IQR/quantile/adjustments/fallback)، match (weights/hard filters)، import (rate card/multipliers/sensitivity)، TCO.
- **Integration**: SQL market/materialized view، نمونه‌ی کم، دسته‌ی خالی، province.
- **E2E (Playwright)**: خرید، فروش، واردات؛ URL share؛ back/forward؛ empty state.
- **Visual**: اسکرین‌شات لایت/دارک/موبایل برای هر بخش.
- **گیت**: `tsc --noEmit`، eslint فایل‌های جدید، vitest، `next build`; بک‌اند `npm run verify`.

### پایش

- لاگ latency/error هر endpoint.
- cache hit ratio برای market.
- درصد پاسخ‌های `sufficient=false`.
- رویدادهای محصول:
  - `decision_mode_selected`
  - `need_submitted`
  - `candidate_selected`
  - `valuation_calculated`
  - `import_quote_calculated`
  - `report_exported`
  - `listing_clicked`
- هشدار داده: افت نمونه، جهش قیمت، نرخ‌نامه‌ی منقضی.

---

## ۱۱. نقشه‌ی راه

| فاز | کار | برآورد |
|---|---|---|
| ۰ | قراردادها + مهاجرت‌ها + market endpoint + rate cards + feature flag | ۲–۳ روز |
| ۱ | پوسته‌ی اتاق تصمیم + نیاز + تطبیق + بازار + URL state + redirects | ۳–۴ روز |
| ۲ | ارزش‌گذاری + نمودارها + TCO | ۳–۴ روز |
| ۳ | واردات + تصمیم + خروجی/اشتراک | ۲–۳ روز |
| ۴ | تست، a11y، SEO، پایش، polish | ۱–۲ روز |

**جمع:** حدود ۱۲–۱۶ روز مهندسی. برای تحویل سریع، **برش عمودی** پیشنهاد می‌شود:

> بازار + تطبیق + ارزش‌گذاری برای دسته‌ی «سواری» → سپس واردات و TCO.

### معیار پذیرش

- هیچ عددی بدون `sampleSize`/`source`/`generatedAt` نمایش داده نشود.
- همه‌ی حالت‌ها با URL قابل اشتراک باشند.
- نرخ‌نامه/فرض‌ها فقط از سرور بیایند.
- در موبایل ۳۹۰px بدون اسکرول افقی خوانا باشد.
- ۳۰۰ آگهی دمو (sold) سری ۱۲ ماهه را پر کند.
- تست‌های الگوریتم و E2E پاس شوند.

---

## ۱۲. ریسک‌ها و تصمیم‌های باز

1. **کمبود داده:** ۶ آگهی، یک ماه، بدون تاریخچه. تا داده‌ی واقعی نباشد، صفحه باید صادقانه empty/کم‌نمونه باشد. تصمیم: seed دمو با sold یا انتظار برای داده؟
2. **نرخ‌نامه‌ی گمرکی:** منبع، مالک و تناوب به‌روزرسانی مشخص شود؛ مسئولیت حقوقی disclaimer.
3. **داده‌ی امتیاز مدل:** مصرف سوخت/اطمینان/قطعات از کجا؟ یک جدول curated با منبع لازم است؛ بدون آن matchmaker «دقیق‌نما» می‌شود.
4. **مسیر canonical:** `/market-pulse` یا `/decision`؟ پیشنهاد: حفظ `/market-pulse`.
5. **حالت واردات:** پشت `FEATURES.importedVehicles` بماند.
6. **حجم صفحه:** گزارش بلند است؛ ناوبری لنگرشده + ریل چسبان + حالت‌ها لازم است.
7. **داده‌ی تاریخی:** `listing_price_events` از امروز به بعد جمع می‌شود؛ گذشته قابل بازسازی نیست مگر با snapshot.

---

## ۱۳. پروتوتایپ

- فایل: `docs/design/prototype/decision-center.html`
- اجرا: `node Temp/design-audit/serve.mjs` → `http://localhost:5055/decision-center.html`
- تعاملی:
  - تغییر حالت (خرید/فروش/واردات)
  - انتخاب خودرو از چیپ‌ها/کارت‌ها
  - بودجه، نیاز، بازه‌ی بازار
  - ورودی‌های واردات + محاسبه‌ی زنده
  - تولتیپ نمودارها، تم روشن/تاریک، ریسپانسیو
- داده‌ی پروتوتایپ **نمونه** است؛ هدف نمایش معماری اطلاعات، زبان بصری و رفتار است، نه اعداد نهایی.

### نمودارهای پروتوتایپ

| # | نمودار | بخش |
|---|---|---|
| ۱ | روند قیمت (خطی + دوره قبل) | بازار |
| ۲ | حرارت بازار (Heatmap) | بازار |
| ۳ | توزیع قیمت (هیستوگرام + میانه) | بازار |
| ۴ | عرضه‌ی استان‌ها | بازار |
| ۵ | رادار تطبیق | تطبیق |
| ۶ | ترکیب امتیاز (Stacked) | تطبیق |
| ۷ | بازه‌ی ارزش + نشانگر قیمت | ارزش‌گذاری |
| ۸ | نقشه‌ی قیمت × کارکرد (Scatter) | ارزش‌گذاری |
| ۹ | تعدیل ارزش (Factor) | ارزش‌گذاری |
| ۱۰ | استهلاک ۵ ساله | ارزش‌گذاری |
| ۱۱ | هزینه‌ی انباشته ۵ سال | هزینه مالکیت |
| ۱۲ | دونات ترکیب هزینه | هزینه مالکیت |
| ۱۳ | حساسیت (Tornado) | هزینه مالکیت |
| ۱۴ | آبشار هزینه واردات | واردات |
| ۱۵ | واردات در برابر داخلی | واردات |
| ۱۶ | حساسیت نرخ ارز | واردات |
| ۱۷ | ماتریس تصمیم | تصمیم |

---

## ۱۴. جمع‌بندی

این ادغام فقط «چهار تب در یک صفحه» نیست. ارزش واقعی در **یک زمینه‌ی مشترک + سرویس‌های مستقل + محاسبه‌ی سرویس‌سمت + گزارش قابل توضیح** است. اگر این اصول رعایت شوند، صفحه هم «پرمیوم» می‌شود و هم قابل دفاع؛ اگر فقط UI چهار صفحه را کنار هم بگذاریم، یک داشبورد بزرگ و شکننده می‌سازیم.
