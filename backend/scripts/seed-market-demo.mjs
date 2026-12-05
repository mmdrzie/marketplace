/**
 * Development-only market history seed.
 *
 * Creates `sold` listings with historical `published_at` so the market chart has
 * a 12-month cohort. Sold rows never appear in public active listings.
 *
 *   node scripts/seed-market-demo.mjs
 *   node scripts/seed-market-demo.mjs --remove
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
const remove = process.argv.includes('--remove');
const SELLER = 'b6b73864-703d-48c8-8488-5298398445f9';

const CATEGORIES = [
  { id: 19, modelId: 4861, provinceId: 70, cityId: 63, image: '/demo/sedan-207-1.jpg', baseToman: 3_600_000_000, label: 'سدان' },
  { id: 20, modelId: 5219, provinceId: 66, cityId: 78, image: '/demo/suv-tiggo-1.jpg', baseToman: 1_750_000_000, label: 'شاسی‌بلند' },
  { id: 22, modelId: 5219, provinceId: 70, cityId: 69, image: '/demo/truck-foton-1.jpg', baseToman: 3_100_000_000, label: 'کامیون' },
  { id: 48, modelId: 5219, provinceId: 66, cityId: 79, image: '/demo/loader-wa470-1.jpg', baseToman: 13_500_000_000, label: 'لودر' },
  { id: 55, modelId: 5219, provinceId: 70, cityId: 75, image: '/demo/tractor-mf285-1.jpg', baseToman: 900_000_000, label: 'تراکتور' },
  { id: 45, modelId: 5219, provinceId: 66, cityId: 82, image: '/demo/excavator-cat-1.jpg', baseToman: 8_200_000_000, label: 'بیل مکانیکی' },
];

function monthDate(monthsAgo, day = 12) {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - monthsAgo, day, 10, 0, 0));
}

async function main() {
  if (remove) {
    const res = await pool.query(`DELETE FROM listings WHERE slug LIKE 'market-demo-%'`);
    await pool.query('REFRESH MATERIALIZED VIEW CONCURRENTLY market_monthly').catch(() => {});
    console.log(`[market-seed] removed ${res.rowCount} demo rows`);
    return;
  }

  const existing = await pool.query(`SELECT COUNT(*)::int AS n FROM listings WHERE slug LIKE 'market-demo-%'`);
  if (existing.rows[0].n > 0) {
    console.log(`[market-seed] ${existing.rows[0].n} rows already exist; removing first`);
    await pool.query(`DELETE FROM listings WHERE slug LIKE 'market-demo-%'`);
  }

  let inserted = 0;
  for (let monthsAgo = 11; monthsAgo >= 0; monthsAgo--) {
    const at = monthDate(monthsAgo);
    const growth = 1 + (11 - monthsAgo) * 0.012;
    for (const [categoryIndex, category] of CATEGORIES.entries()) {
      for (let copy = 0; copy < 2; copy++) {
        const noise = 0.96 + ((monthsAgo * 7 + copy * 3 + categoryIndex) % 9) * 0.01;
        const priceToman = Math.round(category.baseToman * growth * noise);
        const priceIrr = priceToman * 10;
        const year = 1398 + ((monthsAgo + copy) % 7);
        const mileage = 15_000 + ((monthsAgo * 4_000 + copy * 9_000) % 120_000);
        const slug = `market-demo-${monthsAgo}-${category.id}-${copy}`;
        const title = `[داده نمونه بازار] ${category.label} ${copy + 1} — ${at.getUTCFullYear()}`;
        const soldAt = new Date(at.getTime() + 20 * 24 * 60 * 60 * 1000);
        const insertedRow = await pool.query(
          `INSERT INTO listings
            (user_id, category_id, province_id, city_id, title, slug, description, price,
             price_type, status, views, primary_image, year, mileage, vehicle_model_id,
             published_at, created_at, updated_at, sold_at, sold_price)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'fixed','sold',$9,$10,$11,$12,$13,$14,$14,$14,$15,$8)
           RETURNING id`,
          [
            SELLER,
            category.id,
            category.provinceId,
            category.cityId,
            title,
            slug,
            'رکورد تاریخی برای نمودار بازار (فقط محیط توسعه).',
            priceIrr,
            50 + ((monthsAgo * 13 + categoryIndex * 17) % 400),
            category.image,
            year,
            mileage,
            category.modelId,
            at,
            soldAt,
          ],
        );
        // The trigger records the insert at NOW(); move that first event back to
        // the publication date so re-seeding keeps the historical chart shape.
        await pool.query(
          `UPDATE listing_price_events
              SET recorded_at = $1, source = 'seed'
            WHERE listing_id = $2 AND source = 'trigger'`,
          [at, insertedRow.rows[0].id],
        );
        inserted++;
      }
    }
  }
  await pool.query('REFRESH MATERIALIZED VIEW CONCURRENTLY market_monthly').catch(() => {});
  console.log(`[market-seed] inserted ${inserted} sold demo rows`);
}

main()
  .catch((err) => {
    console.error('[market-seed] failed:', err.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
