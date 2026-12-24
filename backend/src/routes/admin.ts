import { Hono } from 'hono';
import { z } from 'zod';
import { zValidator } from '@hono/zod-validator';
import { adminController } from '../container.js';
import { partsController } from '../domain/presentation/parts/PartsController.js';
import { catalogController } from '../domain/presentation/catalog/CatalogController.js';
import { workshopController } from '../domain/presentation/workshop/WorkshopController.js';
import { auth } from '../middleware/auth.js';
import { getDb } from '../config/database.js';
import { categoryRepo } from '../repositories/category.js';
import { AppError } from '../errors.js';
import { insuranceService } from '../domain/services/insuranceService.js';

const router = new Hono();

router.use('*', auth('admin'));

const createUserSchema = z.object({
  email: z.string().email().optional(),
  password: z.string().min(8).max(128),
  name: z.string().min(1).max(100),
  role: z.enum(['user', 'dealer', 'agency', 'store', 'workshop', 'admin']).optional(),
  phone: z.string().optional(),
});

const updateUserSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  role: z.enum(['user', 'dealer', 'agency', 'store', 'workshop', 'admin']).optional(),
  status: z.enum(['active', 'banned', 'suspended']).optional(),
  phone: z.string().optional(),
});

// Users
router.get('/users', (c) => adminController.listUsers(c));
router.post('/users', zValidator('json', createUserSchema), (c) => adminController.createUser(c));
router.put('/users/:id', zValidator('json', updateUserSchema), (c) => adminController.updateUser(c));
router.put('/users/:id/role', zValidator('json', z.object({ role: z.enum(['user', 'dealer', 'agency', 'store', 'workshop', 'admin']) })), (c) => adminController.updateUserRole(c));
router.put('/users/:id/status', zValidator('json', z.object({ status: z.enum(['active', 'banned', 'suspended']) })), async (c) => {
  const { status } = c.req.valid('json');
  const db = await getDb();
  const { rows } = await db.query(
    'UPDATE users SET status = $1, updated_at = NOW() WHERE id = $2 AND deleted_at IS NULL RETURNING id, email, name, role, status',
    [status, c.req.param('id')],
  );
  if (!rows[0]) return c.json({ success: false, error: { message: 'User not found' } }, 404);
  return c.json({ success: true, data: rows[0] });
});
router.delete('/users/:id', async (c) => {
  const db = await getDb();
  const { rows } = await db.query(
    'UPDATE users SET deleted_at = NOW(), updated_at = NOW() WHERE id = $1 AND deleted_at IS NULL RETURNING id',
    [c.req.param('id')],
  );
  if (!rows[0]) return c.json({ success: false, error: { message: 'User not found' } }, 404);
  return c.json({ success: true, data: { id: (rows[0] as { id: string }).id } });
});

// Platform settings (single app_settings row)
const SETTING_KEYS = ['maintenance_mode', 'max_listings_per_user'] as const;
router.get('/settings', async (c) => {
  const db = await getDb();
  await db.query(
    `INSERT INTO app_settings (maintenance_mode, max_listings_per_user, default_listings_limit, featured_price, subscription_price)
     SELECT false, 50, 5, 50000, 200000
      WHERE NOT EXISTS (SELECT 1 FROM app_settings)`,
  );
  const { rows } = await db.query(
    `SELECT maintenance_mode, max_listings_per_user, default_listings_limit, featured_price, subscription_price
       FROM app_settings ORDER BY id ASC LIMIT 1`,
  );
  const row = rows[0] as Record<string, unknown> | undefined;
  const data = SETTING_KEYS.map((key) => ({
    key,
    value: row?.[key] ?? '',
    type: typeof row?.[key] === 'boolean' ? 'boolean' : typeof row?.[key] === 'number' ? 'integer' : 'string',
  }));
  return c.json({ success: true, data });
});
router.put('/settings', zValidator('json', z.object({
  settings: z.array(z.object({ key: z.string(), value: z.union([z.string(), z.number(), z.boolean()]) })).max(50),
})), async (c) => {
  const { settings } = c.req.valid('json');
  const db = await getDb();
  await db.query(
    `INSERT INTO app_settings (maintenance_mode, max_listings_per_user, default_listings_limit, featured_price, subscription_price)
     SELECT false, 50, 5, 50000, 200000
      WHERE NOT EXISTS (SELECT 1 FROM app_settings)`,
  );
  const allowed = new Set<string>(SETTING_KEYS);
  const fields: string[] = [];
  const values: unknown[] = [];
  let idx = 1;
  for (const setting of settings) {
    if (!allowed.has(setting.key)) continue;
    fields.push(`${setting.key} = $${idx++}`);
    values.push(setting.value);
  }
  if (!fields.length) return c.json({ success: false, error: { message: 'No valid settings' } }, 422);
  const { rows } = await db.query(
    `UPDATE app_settings SET ${fields.join(', ')}, updated_at = NOW()
      WHERE id = (SELECT id FROM app_settings ORDER BY id ASC LIMIT 1)
      RETURNING *`,
    values,
  );
  return c.json({ success: true, data: rows[0] ?? null });
});

// Reports moderation
router.get('/reports', async (c) => {
  const db = await getDb();
  const { rows } = await db.query(
    `SELECT r.*, l.title AS listing_title, l.slug AS listing_slug, u.name AS reporter_name
       FROM reports r
       LEFT JOIN listings l ON l.id = r.listing_id
       LEFT JOIN users u ON u.id = r.user_id
      ORDER BY r.created_at DESC LIMIT 500`,
  );
  return c.json({
    success: true,
    data: (rows as Record<string, unknown>[]).map((row) => ({
      ...row,
      reporter: { name: row.reporter_name ?? 'کاربر' },
      listing: {
        title: row.listing_title ?? '',
        slug: row.listing_slug ?? '',
      },
    })),
  });
});
router.put('/reports/:id', zValidator('json', z.object({ status: z.enum(['pending', 'reviewed', 'dismissed', 'resolved']) })), async (c) => {
  const { status } = c.req.valid('json');
  const db = await getDb();
  const { rows } = await db.query(
    'UPDATE reports SET status = $1 WHERE id = $2 RETURNING *',
    [status, c.req.param('id')],
  );
  if (!rows[0]) return c.json({ success: false, error: { message: 'Report not found' } }, 404);
  return c.json({ success: true, data: rows[0] });
});

// Category tree (used by the admin categories page; the public route is
// /categories with the same repository but no admin guard).
router.post('/categories', zValidator('json', z.object({
  name: z.string().min(1).max(120),
  slug: z.string().min(1).max(120).regex(/^[a-z0-9-]+$/),
  name_en: z.string().max(120).optional(),
  parent_id: z.number().int().positive().nullable().optional(),
})), async (c) => {
  const body = c.req.valid('json');
  const existing = await categoryRepo.findBySlug(body.slug);
  if (existing) throw AppError.resourceConflict('Category slug already exists');
  const category = await categoryRepo.create(body);
  return c.json({ success: true, data: category }, 201);
});

// Stores management
router.get('/stores', (c) => partsController.adminListStores(c));
router.put('/stores/:id/approve', (c) => partsController.adminApproveStore(c));
router.put('/stores/:id/reject', zValidator('json', z.object({ note: z.string() })), (c) => partsController.adminRejectStore(c));

// Parts catalog
router.get('/parts', (c) => partsController.adminListParts(c));
router.post('/parts', (c) => partsController.adminCreatePart(c));
router.put('/parts/:id', (c) => partsController.adminUpdatePart(c));
router.put('/parts/:id/specs', (c) => partsController.adminSetPartSpecs(c));
router.delete('/parts/:id', (c) => partsController.adminDeletePart(c));

// Parts categories
router.get('/parts-categories', (c) => partsController.adminListCategories(c));
router.post('/parts-categories', (c) => partsController.adminCreateCategory(c));
router.put('/parts-categories/:id', (c) => partsController.adminUpdateCategory(c));
router.delete('/parts-categories/:id', (c) => partsController.adminDeleteCategory(c));

// Catalog categories (generic — one CRUD for tuning, audio, camping, ...)
router.get('/catalog-categories', (c) => catalogController.adminListCategories(c));
router.post('/catalog-categories', (c) => catalogController.adminCreateCategory(c));
router.put('/catalog-categories/:id', (c) => catalogController.adminUpdateCategory(c));
router.delete('/catalog-categories/:id', (c) => catalogController.adminDeleteCategory(c));
router.put('/catalog-categories/:id/restore', (c) => catalogController.adminRestoreCategory(c));

// Read-only lookups (Configuration — no CRUD)
router.get('/part-types', (c) => partsController.adminListPartTypes(c));
router.get('/catalog-types', (c) => partsController.adminListCatalogTypes(c));

// Suggestions
router.get('/parts/suggestions', (c) => partsController.adminListSuggestions(c));
router.put('/parts/suggestions/:id/approve', (c) => partsController.adminApproveSuggestion(c));
router.put('/parts/suggestions/:id/reject', zValidator('json', z.object({ note: z.string() })), (c) => partsController.adminRejectSuggestion(c));

// Workshops (تعمیرکار / تیونر)
router.get('/workshops', (c) => workshopController.adminList(c));
router.put('/workshops/:id/approve', (c) => workshopController.adminApprove(c));
router.put('/workshops/:id/reject', zValidator('json', z.object({ note: z.string() })), (c) => workshopController.adminReject(c));
router.put('/workshops/:id/suspend', (c) => workshopController.adminSuspend(c));
router.put('/workshops/:id', (c) => workshopController.adminUpdate(c));
router.delete('/workshops/:id', (c) => workshopController.adminDelete(c));

router.get('/insurance', async (c) => {
  const rows = await insuranceService.listLeads();
  return c.json({ success: true, data: rows });
});

router.patch('/insurance/:id', zValidator('json', z.object({
  status: z.enum(['new', 'contacted', 'quoted', 'closed']),
})), async (c) => {
  const { status } = c.req.valid('json');
  const row = await insuranceService.updateLeadStatus(Number(c.req.param('id')), status);
  if (!row) throw AppError.notFound('Lead not found');
  return c.json({ success: true, data: row });
});

// News ingestion monitoring and manual retry reset
router.get('/news/status', async (c) => {
  const db = await getDb();
  const [sources, runs] = await Promise.all([
    db.query(
      `SELECT slug, name, is_active, category_hint, last_status, last_error,
              last_fetched_at, next_retry_at, consecutive_failures
         FROM news_sources
        ORDER BY sort_order ASC, id ASC`,
    ),
    db.query(
      `SELECT id, trigger, status, sources_total, sources_ok, sources_failed,
              items_fetched, items_new, items_duplicate, items_skipped,
              errors, started_at, finished_at
         FROM news_ingest_runs
        ORDER BY id DESC
        LIMIT 15`,
    ),
  ]);
  return c.json({ success: true, data: { sources: sources.rows, runs: runs.rows } });
});

router.post('/news/sources/:slug/reset', async (c) => {
  const db = await getDb();
  const { rows } = await db.query(
    `UPDATE news_sources
        SET consecutive_failures = 0, next_retry_at = NULL, last_status = NULL,
            last_error = NULL, updated_at = NOW()
      WHERE slug = $1
      RETURNING slug`,
    [c.req.param('slug')],
  );
  if (!rows[0]) return c.json({ success: false, error: { message: 'Source not found' } }, 404);
  return c.json({ success: true, data: rows[0] });
});

export { router as adminRouter };
