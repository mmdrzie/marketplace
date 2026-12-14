import { Hono } from 'hono';
import { z } from 'zod';
import { zValidator } from '@hono/zod-validator';
import { provinceRepo } from '../repositories/province.js';
import { auth } from '../middleware/auth.js';
import { AppError } from '../errors.js';
import { getDb } from '../config/database.js';

const router = new Hono();

// Public: get all provinces with cities
router.get('/', async (c) => {
  const provinces = await provinceRepo.findAll();
  const citiesByProvince = await provinceRepo.findAllCities();
  const result = provinces.map((p) => ({
    ...p,
    cities: citiesByProvince[p.id] ?? [],
  }));
  return c.json({ success: true, data: result });
});

// Public: get cities by province slug
router.get('/:slug/cities', async (c) => {
  const slug = c.req.param('slug');
  const province = await provinceRepo.findBySlug(slug);
  if (!province) throw AppError.notFound('Province not found');
  const cities = await provinceRepo.findCities(province.id);
  return c.json({ success: true, data: cities });
});

// Admin: create/delete provinces and cities
router.post('/', auth('admin'), zValidator('json', z.object({
  name: z.string().min(1).max(100),
  slug: z.string().min(1).max(100).regex(/^[a-z0-9-]+$/),
  sort_order: z.number().int().min(0).optional(),
})), async (c) => {
  const body = c.req.valid('json');
  const db = await getDb();
  const { rows } = await db.query(
    'INSERT INTO provinces (name, slug, sort_order) VALUES ($1, $2, $3) RETURNING *',
    [body.name, body.slug, body.sort_order ?? 0],
  );
  return c.json({ success: true, data: rows[0] }, 201);
});

router.delete('/:id', auth('admin'), async (c) => {
  const id = parseInt(c.req.param('id') || '', 10);
  if (!id) throw AppError.validation('Invalid province id');
  const db = await getDb();
  await db.query('DELETE FROM provinces WHERE id = $1', [id]);
  return c.json({ success: true, data: null });
});

router.post('/:id/cities', auth('admin'), zValidator('json', z.object({
  name: z.string().min(1).max(100),
})), async (c) => {
  const provinceId = parseInt(c.req.param('id') || '', 10);
  if (!provinceId) throw AppError.validation('Invalid province id');
  const { name } = c.req.valid('json');
  const db = await getDb();
  const { rows } = await db.query(
    'INSERT INTO cities (province_id, name) VALUES ($1, $2) RETURNING *',
    [provinceId, name],
  );
  return c.json({ success: true, data: rows[0] }, 201);
});

export { router as provinceRouter };

const cityRouter = new Hono();
cityRouter.delete('/:id', auth('admin'), async (c) => {
  const id = parseInt(c.req.param('id') || '', 10);
  if (!id) throw AppError.validation('Invalid city id');
  const db = await getDb();
  await db.query('DELETE FROM cities WHERE id = $1', [id]);
  return c.json({ success: true, data: null });
});
export { cityRouter };
