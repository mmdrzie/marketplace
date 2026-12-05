/**
 * Prepares the demo content for the unified /articles hub.
 *
 * What it does (idempotent):
 *  - adds the "buying_news" category,
 *  - assigns categories to the existing demo articles,
 *  - marks one news item as pinned (lead story),
 *  - converts the legacy markdown article to HTML,
 *  - seeds tags and related-content links.
 *
 * Run from the backend folder: node scripts/seed-content-hub.mjs
 */
import 'dotenv/config';
import pg from 'pg';

const client = new pg.Client({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

const MARKET_BODY = `
<h2>بازار خودروهای داخلی</h2>
<p>قیمت خودروهای پرطرفدار داخلی در ماه‌های اخیر با نوسان محدودی همراه بوده است. عرضه خودرو در طرح‌های فروش و تغییرات نرخ ارز، دو عامل اصلی شکل‌دهنده این نوسان بوده‌اند.</p>
<p>در بازار دست‌دوم، خودروهای کم‌کارکرد همچنان تقاضای بیشتری دارند و فاصله قیمتی میان یک دستگاه سالم و نمونه‌های نیازمند تعمیر، بیشتر شده است.</p>
<h2>خودروهای وارداتی</h2>
<p>ورود مدل‌های جدید وارداتی، انتخاب خریداران در بازه قیمتی بالاتر را گسترده‌تر کرده است. البته قیمت نهایی این خودروها به تعرفه گمرکی، نرخ ارز و هزینه‌های شماره‌گذاری وابسته است.</p>
<p>کارشناسان بازار معتقدند عرضه پیوسته و شفاف اطلاعات قیمت، مهم‌ترین عامل برای جلوگیری از هیجان قیمتی در این بخش است.</p>
<h2>پیش‌بینی روند بازار</h2>
<p>با نزدیک‌شدن به پایان فصل، انتظار می‌رود تقاضا برای خودروهای خانوادگی و شاسی‌بلندهای اقتصادی بیشتر شود. در مقابل، خودروهای پرمصرف ممکن است با کاهش تقاضا روبه‌رو شوند.</p>
<p>برای خریداران، مقایسه قیمت روز با آگهی‌های مشابه و بررسی سابقه خودرو از تصمیم‌گیری احساسی جلوگیری می‌کند.</p>
<h2>چه خبر برای خریداران؟</h2>
<ul>
  <li>قیمت روز خودروهای داخلی و وارداتی را قبل از معامله بررسی کنید.</li>
  <li>در خرید دست‌دوم، وضعیت فنی و اصالت مدارک را جدی بگیرید.</li>
  <li>برای مقایسه دقیق‌تر، از ابزارهای برآورد قیمت و مقایسه آگهی استفاده کنید.</li>
</ul>
<p>بازار خودرو همیشه فرصت‌ها و ریسک‌های خودش را دارد؛ تصمیم آگاهانه، مهم‌ترین سرمایه خریدار است.</p>
`.trim();

const EV_BODY = `
<h2>مدل‌های جدید</h2>
<p>نخستین سری خودروهای برقی وارداتی با تمرکز بر مصرف شهری و تجربه رانندگی آرام به بازار ایران رسیدند. این مدل‌ها در دو بدنه سدان و کراس‌اوور عرضه شده‌اند.</p>
<p>خودروهای برقی برای مسیرهای کوتاه شهری گزینه جذابی هستند؛ اما خریداران باید زیرساخت شارژ و هزینه نگهداری باتری را هم در محاسبه خود لحاظ کنند.</p>
<h2>زیرساخت شارژ</h2>
<p>برنامه توسعه ایستگاه‌های شارژ در شهرهای بزرگ آغاز شده است. شارژ خانگی و شارژ سریع در ایستگاه‌های عمومی، دو مسیر اصلی تأمین انرژی این خودروها هستند.</p>
<p>دسترسی به شارژر و زمان شارژ، برای بسیاری از خریداران مهم‌تر از شتاب اولیه خودرو است. به همین دلیل، توسعه زیرساخت نقش کلیدی در پذیرش این خودروها دارد.</p>
<h2>تأثیر بر بازار</h2>
<p>ورود خودروهای برقی می‌تواند سهم خودروهای بنزینی در سفرهای شهری را کاهش دهد و نگاه خریداران به هزینه‌های انرژی را تغییر دهد.</p>
<p>در کوتاه‌مدت، این خودروها بخش کوچکی از بازار را تشکیل می‌دهند؛ اما روند جهانی و سیاست‌های حمایتی می‌تواند سرعت رشد آن‌ها را افزایش دهد.</p>
<h2>چالش‌های پیش رو</h2>
<ul>
  <li>هزینه اولیه بالاتر نسبت به خودروهای بنزینی هم‌رده.</li>
  <li>نیاز به توسعه ایستگاه‌های شارژ و خدمات پس از فروش تخصصی.</li>
  <li>مدیریت حرارتی و عمر باتری در شرایط آب‌وهوایی مختلف.</li>
</ul>
<p>با رفع این چالش‌ها، خودروهای برقی می‌توانند به یکی از گزینه‌های جدی بازار شهری تبدیل شوند.</p>
`.trim();

const USED_CAR_BODY = `
<h2>بررسی وضعیت بدنه</h2>
<p>بدنه خودرو باید از نظر رنگ، صاف‌کاری و زنگ‌زدگی بررسی شود. تفاوت رنگ بین درها و گلگیرها، لکه‌های رنگ روی پیچ‌ها و موج‌های نامنظم بدنه از نشانه‌های تصادف یا تعمیر سنگین است.</p>
<p>در بازدید بدنه، زیر درها، رکاب‌ها، گوشه‌های گلگیر و کف صندوق را دقیق بررسی کنید؛ زنگ‌زدگی پنهان معمولاً در همین نقاط شروع می‌شود.</p>
<h2>بررسی وضعیت فنی</h2>
<p>موتور، گیربکس و سیستم تعلیق از مهم‌ترین بخش‌های فنی هستند. صدای غیرعادی موتور، لرزش در دور آرام، تأخیر در تعویض دنده و صدای کمک‌فنرها را جدی بگیرید.</p>
<p>در صورت امکان، خودرو را به یک کارشناس فنی مستقل نشان دهید. خواندن کدهای خطا با دستگاه دیاگ می‌تواند برخی مشکلات پنهان را قبل از خرید مشخص کند.</p>
<h2>مدارک، بیمه و قیمت</h2>
<p>اصالت سند، تعداد مالکان، سابقه بیمه و وضعیت خلافی خودرو را استعلام کنید. قیمت پیشنهادی را با آگهی‌های مشابه و قیمت روز بازار مقایسه کنید تا معامله با دید بازتری انجام شود.</p>
<p>قبل از پرداخت، قرارداد مکتوب ببندید و وضعیت خودرو را در آن دقیق ثبت کنید.</p>
`.trim();

const TAGS = {
  'new-ev-models-launch': [
    ['ev', 'خودرو برقی'],
    ['import', 'واردات'],
    ['car-news', 'اخبار خودرو'],
  ],
  'car-market-price-trends-summer': [
    ['car-price', 'قیمت خودرو'],
    ['market', 'بازار خودرو'],
    ['summer', 'تابستان'],
  ],
  'used-car-buying-guide': [
    ['used-car', 'خودرو دست دوم'],
    ['buying-guide', 'راهنمای خرید'],
    ['inspection', 'کارشناسی'],
  ],
  'how-car-engine-works': [
    ['engine', 'موتور'],
    ['basics', 'اصول فنی'],
  ],
  'engine-oil-change-guide': [
    ['oil', 'روغن موتور'],
    ['maintenance', 'نگهداری'],
  ],
  'periodic-maintenance-schedule': [
    ['maintenance', 'نگهداری'],
    ['service', 'سرویس دوره‌ای'],
  ],
  'tire-selection-guide': [
    ['tires', 'لاستیک'],
    ['safety', 'ایمنی'],
  ],
  'odbd2-diagnostics-basics': [
    ['diagnostics', 'عیب‌یابی'],
    ['obd', 'OBD'],
  ],
  'brake-maintenance-tips': [
    ['brakes', 'ترمز'],
    ['safety', 'ایمنی'],
  ],
};

const RELATIONS = [
  ['new-ev-models-launch', 'car-market-price-trends-summer'],
  ['new-ev-models-launch', 'engine-oil-change-guide'],
  ['car-market-price-trends-summer', 'used-car-buying-guide'],
  ['used-car-buying-guide', 'periodic-maintenance-schedule'],
  ['how-car-engine-works', 'engine-oil-change-guide'],
  ['periodic-maintenance-schedule', 'brake-maintenance-tips'],
  ['tire-selection-guide', 'brake-maintenance-tips'],
  ['odbd2-diagnostics-basics', 'how-car-engine-works'],
];

const BODIES = {
  'car-market-price-trends-summer': { body: MARKET_BODY, readingTime: 5 },
  'new-ev-models-launch': { body: EV_BODY, readingTime: 4 },
  'used-car-buying-guide': { body: USED_CAR_BODY, readingTime: 3 },
};

const CATEGORY_BY_SLUG = {
  'new-ev-models-launch': 'car_news',
  'car-market-price-trends-summer': 'market_prices',
  'used-car-buying-guide': 'buying_news',
  'how-car-engine-works': 'engine_basics',
  'engine-oil-change-guide': 'fluids_lubricants',
  'periodic-maintenance-schedule': 'maintenance_schedule',
  'tire-selection-guide': 'wheels_tires',
  'odbd2-diagnostics-basics': 'diagnostics',
  'brake-maintenance-tips': 'brakes_safety',
};

const PINNED = new Set([
  'car-market-price-trends-summer',
  'how-car-engine-works',
  'periodic-maintenance-schedule',
]);

async function main() {
  await client.connect();
  await client.query('BEGIN');

  const categoryResult = await client.query(
    `INSERT INTO content_categories (slug, title, description, path, sort_order)
     VALUES ('buying_news', 'راهنمای خرید', 'راهنمای خرید خودرو و انتخاب هوشمند', 'news/buying', 8)
     ON CONFLICT (slug) DO UPDATE
       SET title = EXCLUDED.title,
           description = EXCLUDED.description,
           path = EXCLUDED.path,
           sort_order = EXCLUDED.sort_order
     RETURNING id`,
  );
  const buyingNewsId = categoryResult.rows[0].id;

  const categoryRows = await client.query('SELECT id, slug FROM content_categories');
  const categoryIds = new Map(categoryRows.rows.map((row) => [row.slug, row.id]));
  categoryIds.set('buying_news', buyingNewsId);

  const articleRows = await client.query('SELECT id, slug FROM articles');
  const articleIds = new Map(articleRows.rows.map((row) => [row.slug, row.id]));

  for (const [slug, categorySlug] of Object.entries(CATEGORY_BY_SLUG)) {
    const articleId = articleIds.get(slug);
    const categoryId = categoryIds.get(categorySlug);
    if (!articleId || !categoryId) continue;

    await client.query(
      'UPDATE articles SET category_id = $1, is_pinned = $2 WHERE id = $3',
      [categoryId, PINNED.has(slug), articleId],
    );
  }

  for (const [slug, payload] of Object.entries(BODIES)) {
    const articleId = articleIds.get(slug);
    if (!articleId) continue;
    await client.query(
      'UPDATE articles SET body = $1, reading_time = $2 WHERE id = $3',
      [payload.body, payload.readingTime, articleId],
    );
  }

  // Keep the demo news feed fresh so the hub reads like a live newsroom.
  const NEWS_DATES = {
    'car-market-price-trends-summer': '2 days',
    'new-ev-models-launch': '5 days',
    'used-car-buying-guide': '9 days',
  };

  for (const [slug, interval] of Object.entries(NEWS_DATES)) {
    const articleId = articleIds.get(slug);
    if (!articleId) continue;
    await client.query(
      'UPDATE articles SET published_at = NOW() - $1::interval WHERE id = $2',
      [interval, articleId],
    );
  }

  for (const [slug, tags] of Object.entries(TAGS)) {
    const articleId = articleIds.get(slug);
    if (!articleId) continue;

    await client.query('DELETE FROM content_tag_map WHERE content_id = $1', [articleId]);

    for (const [tagSlug, label] of tags) {
      const tagResult = await client.query(
        `INSERT INTO content_tags (slug, label)
         VALUES ($1, $2)
         ON CONFLICT (slug) DO UPDATE SET label = EXCLUDED.label
         RETURNING id`,
        [tagSlug, label],
      );
      await client.query(
        'INSERT INTO content_tag_map (content_id, tag_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
        [articleId, tagResult.rows[0].id],
      );
    }
  }

  for (const [contentSlug, relatedSlug] of RELATIONS) {
    const contentId = articleIds.get(contentSlug);
    const relatedId = articleIds.get(relatedSlug);
    if (!contentId || !relatedId || contentId === relatedId) continue;

    await client.query(
      `INSERT INTO content_relations (content_id, related_content_id, relation_type)
       VALUES ($1, $2, 'related')
       ON CONFLICT DO NOTHING`,
      [contentId, relatedId],
    );
  }

  await client.query('COMMIT');

  console.log('Content hub demo data is ready.');
  console.log(`  categories: ${Object.keys(CATEGORY_BY_SLUG).length} articles mapped`);
  console.log(`  tags: ${Object.values(TAGS).reduce((sum, list) => sum + list.length, 0)} tag links`);
  console.log(`  relations: ${RELATIONS.length} links`);
}

main()
  .catch(async (error) => {
    try {
      await client.query('ROLLBACK');
    } catch {
      // ignore rollback errors
    }
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await client.end();
  });
