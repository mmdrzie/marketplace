/**
 * Demo listings for UI testing.
 *
 *   node scripts/seed-demo-listings.mjs          # create/refresh demo listings
 *   node scripts/seed-demo-listings.mjs --remove # delete them
 *
 * Only touches rows whose slug starts with `demo-`.
 */
import pg from 'pg';
import fs from 'node:fs';
import path from 'node:path';

const envPath = path.resolve(process.cwd(), '.env');
const env = fs.readFileSync(envPath, 'utf8');
const connectionString = env
  .split(/\r?\n/)
  .find((line) => line.startsWith('DATABASE_URL='))
  ?.slice('DATABASE_URL='.length)
  .trim();

if (!connectionString) throw new Error('DATABASE_URL not found in backend/.env');

const pool = new pg.Pool({ connectionString, ssl: { rejectUnauthorized: false } });

const SELLER = 'b6b73864-703d-48c8-8488-5298398445f9'; // dealer@marketplace.com — نماینده نمونه
const MODEL_FALLBACK = 5219; // چری تیگو 5 اکسلنت (only used because vehicle_model_id is NOT NULL)

const ATTR = {
  gearbox: 604,
  fuel: 605,
  color: 606,
  body: 607,
  cylinders: 608,
  drivetrain: 609,
};

const LISTINGS = [
  {
    slug: 'demo-peugeot-207-panorama-1402',
    title: 'پژو ۲۰۷ اتوماتیک پانوراما، مدل ۱۴۰۲',
    categoryId: 19,
    modelId: 4861,
    price: 48_500_000_000,
    priceType: 'fixed',
    year: 1402,
    mileage: 28_500,
    provinceId: 70,
    cityId: 63,
    featured: true,
    views: 1240,
    images: ['/demo/sedan-207-1.jpg', '/demo/sedan-207-2.jpg'],
    publishedHoursAgo: 2,
    description:
      'پژو ۲۰۷ پانوراما اتوماتیک، مدل ۱۴۰۲، رنگ سفید، بدون رنگ‌شدگی و بدون تصادف.\n' +
      'بیمه بدنه تا پایان سال، لاستیک‌ها ۸۰٪، سرویس دوره‌ای به‌طور کامل در نمایندگی انجام شده است.\n' +
      'فروش به دلیل مهاجرت؛ امکان بازدید و کارشناسی در تهران، محدوده سعادت‌آباد.',
    attributes: [
      [ATTR.gearbox, 'اتوماتیک'],
      [ATTR.fuel, 'بنزین'],
      [ATTR.color, 'سفید'],
      [ATTR.body, 'سالم'],
      [ATTR.cylinders, '۴'],
      [ATTR.drivetrain, 'دیفرانسیل جلو'],
    ],
  },
  {
    slug: 'demo-chery-tiggo5-excellent-1402',
    title: 'چری تیگو ۵ اکسلنت، مدل ۱۴۰۲',
    categoryId: 20,
    modelId: 5219,
    price: 18_500_000_000,
    priceType: 'negotiable',
    year: 1402,
    mileage: 32_000,
    provinceId: 66,
    cityId: 78,
    featured: true,
    views: 860,
    images: ['/demo/suv-tiggo-1.jpg', '/demo/suv-tiggo-2.jpg'],
    publishedHoursAgo: 5,
    description:
      'چری تیگو ۵ اکسلنت اتوماتیک، مدل ۱۴۰۲، تک‌برگ و بیمه شخص ثالث کامل.\n' +
      'همه سرویس‌ها در نمایندگی چری ثبت شده است؛ لاستیک‌ها ۷۰٪ و باتری نو.\n' +
      'قیمت توافقی؛ معاوضه با خودرو سواری نیز بررسی می‌شود. بازدید در اصفهان.',
    attributes: [
      [ATTR.gearbox, 'اتوماتیک'],
      [ATTR.fuel, 'بنزین'],
      [ATTR.color, 'خاکستری'],
      [ATTR.body, 'سالم'],
      [ATTR.cylinders, '۴'],
      [ATTR.drivetrain, 'دیفرانسیل جلو'],
    ],
  },
  {
    slug: 'demo-komatsu-wa470-2018',
    title: 'لودر کوماتسو WA470، مدل ۲۰۱۸',
    categoryId: 48,
    modelId: MODEL_FALLBACK,
    price: 145_000_000_000,
    priceType: 'negotiable',
    year: 1397,
    mileage: 8_900,
    provinceId: 66,
    cityId: 79,
    featured: true,
    views: 640,
    images: ['/demo/loader-wa470-1.jpg', '/demo/loader-wa470-2.jpg'],
    publishedHoursAgo: 24,
    description:
      'لودر چرخی کوماتسو WA470، ساخت ۲۰۱۸، ساعت کار ۸٬۹۰۰، موتور و گیربکس سالم و بدون تعمیر اساسی.\n' +
      'باکت ۴٫۲ متر مکعبی، لاستیک‌ها ۷۵٪، سیستم هیدرولیک بدون نشتی.\n' +
      'قابل بازدید در کاشان، با امکان حمل به محل خریدار. قیمت توافقی.',
    attributes: [
      [ATTR.gearbox, 'اتوماتیک'],
      [ATTR.fuel, 'دیزل'],
      [ATTR.color, 'زرد'],
      [ATTR.body, 'سالم'],
    ],
  },
  {
    slug: 'demo-massey-ferguson-285-1399',
    title: 'تراکتور مسی فرگوسن ۲۸۵، مدل ۱۳۹۹',
    categoryId: 55,
    modelId: MODEL_FALLBACK,
    price: 9_800_000_000,
    priceType: 'fixed',
    year: 1399,
    mileage: 1_200,
    provinceId: 70,
    cityId: 75,
    featured: false,
    views: 410,
    images: ['/demo/tractor-mf285-1.jpg', '/demo/tractor-mf285-2.jpg'],
    publishedHoursAgo: 48,
    description:
      'تراکتور مسی فرگوسن ۲۸۵، مدل ۱۳۹۹، ساعت کار ۱٬۲۰۰.\n' +
      'موتور بدون روغن‌سوزی، جعبه‌دنده سالم، لاستیک عقب نو و جلو ۸۰٪.\n' +
      'همراه با یک دستگاه تریلر باغی. بازدید در پردیس، تهران.',
    attributes: [
      [ATTR.gearbox, 'دستی'],
      [ATTR.fuel, 'دیزل'],
      [ATTR.color, 'قرمز'],
      [ATTR.body, 'سالم'],
    ],
  },
  {
    slug: 'demo-foton-auman-6x4-1401',
    title: 'کامیون فوتون AUMAN 6x4، مدل ۱۴۰۱',
    categoryId: 22,
    modelId: MODEL_FALLBACK,
    price: 34_000_000_000,
    priceType: 'fixed',
    year: 1401,
    mileage: 145_000,
    provinceId: 70,
    cityId: 69,
    featured: false,
    views: 380,
    images: ['/demo/truck-auman-1.jpg', '/demo/truck-auman-2.jpg'],
    publishedHoursAgo: 72,
    description:
      'کامیون فوتون AUMAN 6x4، مدل ۱۴۰۱، کارکرد ۱۴۵٬۰۰۰ کیلومتر، موتور کامینز ۴۴۰ اسب بخار.\n' +
      'یخچال، کولر، ترمز هوایی سالم، بیمه تا ۶ ماه آینده.\n' +
      'مناسب حمل بار سنگین و جاده. بازدید در اسلامشهر، تهران.',
    attributes: [
      [ATTR.gearbox, 'دستی'],
      [ATTR.fuel, 'دیزل'],
      [ATTR.color, 'سفید'],
      [ATTR.body, 'سالم'],
    ],
  },
  {
    slug: 'demo-cat-320d-2016',
    title: 'بیل مکانیکی کاترپیلار 320D، مدل ۲۰۱۶',
    categoryId: 45,
    modelId: MODEL_FALLBACK,
    price: 89_000_000_000,
    priceType: 'negotiable',
    year: 1395,
    mileage: 11_200,
    provinceId: 66,
    cityId: 82,
    featured: false,
    views: 290,
    images: ['/demo/excavator-320-1.jpg', '/demo/excavator-320-2.jpg'],
    publishedHoursAgo: 96,
    description:
      'بیل مکانیکی چرخی کاترپیلار 320D، ساخت ۲۰۱۶، ساعت کار ۱۱٬۲۰۰.\n' +
      'پمپ و موتور اصلی سالم، شاسی بدون ترک، کابین با کولر و بخاری.\n' +
      'آماده کار؛ بازدید در شاهین‌شهر، اصفهان. قیمت توافقی.',
    attributes: [
      [ATTR.gearbox, 'اتوماتیک'],
      [ATTR.fuel, 'دیزل'],
      [ATTR.color, 'زرد'],
      [ATTR.body, 'سالم'],
    ],
  },
];

async function remove() {
  const res = await pool.query("DELETE FROM listings WHERE slug LIKE 'demo-%'");
  console.log(`removed ${res.rowCount} demo listing(s)`);
}

async function seed() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("DELETE FROM listings WHERE slug LIKE 'demo-%'");

    for (const item of LISTINGS) {
      const { rows } = await client.query(
        `INSERT INTO listings (
           user_id, category_id, province_id, city_id, title, slug, description, price, price_type,
           status, is_featured, views, primary_image, published_at, expires_at, created_at, updated_at,
           year, mileage, vehicle_model_id
         ) VALUES (
           $1, $2, $3, $4, $5, $6, $7, $8, $9,
           'published', $10, $11, $12, NOW() - ($13 || ' hours')::interval, NOW() + INTERVAL '30 days',
           NOW() - ($13 || ' hours')::interval, NOW(),
           $14, $15, $16
         ) RETURNING id, slug`,
        [
          SELLER,
          item.categoryId,
          item.provinceId,
          item.cityId,
          item.title,
          item.slug,
          item.description,
          item.price,
          item.priceType,
          item.featured,
          item.views,
          item.images[0],
          item.publishedHoursAgo,
          item.year,
          item.mileage,
          item.modelId,
        ],
      );

      const listingId = rows[0].id;

      for (let i = 0; i < item.images.length; i++) {
        await client.query(
          `INSERT INTO listing_images (listing_id, url, thumbnail_url, medium_url, is_primary, sort_order)
           VALUES ($1, $2, $2, $2, $3, $4)`,
          [listingId, item.images[i], i === 0, i],
        );
      }

      for (const [attributeId, value] of item.attributes) {
        await client.query(
          `INSERT INTO listing_attributes (listing_id, attribute_id, value)
           VALUES ($1, $2, $3)
           ON CONFLICT (listing_id, attribute_id) DO UPDATE SET value = EXCLUDED.value`,
          [listingId, attributeId, value],
        );
      }

      console.log(`+ ${item.slug}  (id=${listingId})  ${item.title}`);
    }

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

if (process.argv.includes('--remove')) {
  await remove();
} else {
  await seed();
}

const summary = await pool.query(
  `SELECT id, slug, title, price, status, published_at FROM listings WHERE slug LIKE 'demo-%' ORDER BY published_at DESC`,
);
console.log(`\n${summary.rowCount} demo listing(s) in database:`);
for (const row of summary.rows) {
  console.log(`  ${row.id}\t${row.status}\t${row.price}\t${row.slug}`);
}

await pool.end();
