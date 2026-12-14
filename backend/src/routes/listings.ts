import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { unlink } from 'node:fs/promises';
import { listingRepo } from '../repositories/listing.js';
import { categoryRepo } from '../repositories/category.js';
import { favoriteRepo } from '../repositories/favorite.js';
import { auth, optionalAuth } from '../middleware/auth.js';
import { rateLimiter } from '../middleware/rateLimiter.js';
import { AppError } from '../errors.js';
import { permissionService } from '../services/permission/index.js';
import { cache } from '../services/cache/index.js';
import { config } from '../config/index.js';
import { generateSlug } from '../utils/slug.js';
import { OutboxWriter } from '../domain/infrastructure/outbox/OutboxPublisher.js';
import { OutboxRepositoryImpl } from '../domain/infrastructure/outbox/OutboxRepository.impl.js';

const router = new Hono();
const outboxWriter = new OutboxWriter(new OutboxRepositoryImpl());

const createListingSchema = z.object({
  title: z.string().min(1).max(200),
  description: z.string().max(5000).optional(),
  price: z.number().int().min(0).nullable().optional(),
  price_type: z.enum(['fixed', 'negotiable', 'auction']).optional(),
  category_id: z.number().int().positive(),
  vehicleModelId: z.number().int().positive(),
  vehicleVariantId: z.number().int().positive().optional(),
  year: z.number().int().min(1300).max(1500).optional(),
  mileage: z.number().int().min(0).optional(),
  province_id: z.number().int().positive().optional(),
  city_id: z.number().int().positive().optional(),
  attributes: z.array(z.object({ attributeId: z.number().int().positive(), value: z.string() })).optional(),
  images: z.array(z.object({
    url: z.string(),
    thumbnail_url: z.string().optional(),
    medium_url: z.string().optional(),
    is_primary: z.boolean().optional(),
    sort_order: z.number().int().min(0).optional(),
  })).optional(),
});

const updateListingSchema = createListingSchema.partial();

const actionSchema = z.object({
  action: z.enum(['submit', 'sold', 'renew', 'approve', 'reject']),
  reason: z.string().max(1000).optional(),
});

const healthLogSchema = z.object({
  type: z.enum(['repair', 'maintenance', 'oil_change', 'part_replacement', 'accident', 'inspection']),
  title: z.string().min(1).max(200),
  description: z.string().max(2000).optional().default(''),
  date: z.string().min(4).max(30),
  mileage: z.number().int().min(0).optional(),
  cost: z.number().int().min(0).optional().default(0),
  workshop: z.string().max(200).optional().default(''),
  documents: z.array(z.object({ name: z.string().max(200), url: z.string().max(1000) })).max(20).optional().default([]),
});

function healthScore(records: { type: string }[]): number {
  if (!records.length) return 0;
  const weights: Record<string, number> = {
    inspection: 5, oil_change: 4, maintenance: 3, part_replacement: 2, repair: 1, accident: -5,
  };
  let score = 60;
  for (const record of records.slice(0, 20)) score += weights[record.type] ?? 0;
  return Math.max(0, Math.min(100, score));
}

function mapHealthRecord(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    listingId: Number(row.listing_id),
    type: String(row.type ?? 'maintenance'),
    title: String(row.title ?? ''),
    description: String(row.description ?? ''),
    date: row.service_date instanceof Date
      ? row.service_date.toISOString().slice(0, 10)
      : String(row.service_date ?? '').slice(0, 10),
    mileage: row.mileage == null ? undefined : Number(row.mileage),
    cost: Number(row.cost ?? 0),
    workshop: String(row.workshop ?? ''),
    documents: Array.isArray(row.documents) ? row.documents : [],
    createdAt: row.created_at,
  };
}

async function ensureUniqueSlug(baseSlug: string): Promise<string> {
  let slug = baseSlug;
  for (let attempt = 1; attempt <= 10; attempt++) {
    const existing = await listingRepo.findBySlug(slug);
    if (!existing) return slug;
    const suffix = Math.random().toString(36).slice(2, 8);
    slug = `${baseSlug}-${suffix}`;
  }
  return `${baseSlug}-${Date.now()}`;
}

async function deleteMediaFile(url: string) {
  if (config.storage.provider !== 'local') return;
  try {
    const pathname = new URL(url, 'http://local').pathname;
    if (!pathname.startsWith('/uploads/')) return;
    const key = pathname.slice('/uploads/'.length);
    if (!/^[a-zA-Z0-9._-]+$/.test(key) || key.includes('..')) return;
    await unlink(`./uploads/${key}`).catch(() => {});
  } catch {
    // Ignore malformed URLs; they cannot point at a local upload.
  }
}

// GET /listings — public listing list with filters
router.get('/', optionalAuth(), async (c) => {
  const query = c.req.query();
  const user = c.get('user');

  const scope = query.scope;
  if (scope === 'me' && !user) throw AppError.unauthorized();

  const requestedStatus = query.status;
  // Owners may filter their own listings by status; public callers and other
  // users still may not enumerate arbitrary statuses.
  if (requestedStatus && user?.role !== 'admin' && !(scope === 'me' && user)) {
    throw AppError.forbidden('Only admins or the owner (scope=me) can filter by status');
  }

  const minPrice = query.min_price ?? query.price_min;
  const maxPrice = query.max_price ?? query.price_max;

  const parseIntOrUndefined = (v: string | undefined): number | undefined => {
    if (v === undefined) return undefined;
    const n = parseInt(v, 10);
    return Number.isNaN(n) ? undefined : n;
  };

  const filters: Parameters<typeof listingRepo.findAll>[0] = {
    scope: query.scope as 'me' | undefined,
    userId: user?.id,
    seller_id: query.seller_id,
    category: query.category,
    province: query.province || query.province_id,
    q: query.q,
    status: requestedStatus,
    min_price: parseIntOrUndefined(minPrice),
    max_price: parseIntOrUndefined(maxPrice),
    city_id: query.city_id,
    brand: query.brand,
    model: query.model,
    year_from: query.year_from,
    year_to: query.year_to,
    seller_type: query.seller_type,
    mileage_from: query.mileage_from,
    mileage_to: query.mileage_to,
    mileage_zero: query.mileage_zero,
    gearbox: query.gearbox,
    has_photo: query.has_photo,
    has_price: query.has_price,
    color: query.color,
    fuel_type: query.fuel_type,
    special_case: query.special_case,
    body_condition: query.body_condition,
    cylinders: query.cylinders,
    drivetrain: query.drivetrain,
    sort: query.sort as Parameters<typeof listingRepo.findAll>[0]['sort'],
    page: parseIntOrUndefined(query.page),
    perPage: parseIntOrUndefined(query.per_page),
  };

  const perPage = filters.perPage ?? 24;
  const cacheKey = `listings:${JSON.stringify(filters)}`;
  const cached = cache.get<{ data: unknown[]; total: number; page: number; lastPage: number }>(cacheKey);
  if (cached && scope !== 'me') {
    return c.json({
      success: true,
      data: cached.data,
      meta: {
        current_page: cached.page,
        last_page: cached.lastPage,
        per_page: perPage,
        total: cached.total,
      },
    });
  }

  const result = await listingRepo.findAll(filters);

  if (scope !== 'me') {
    cache.set(cacheKey, result, 15000);
  }

  return c.json({
    success: true,
    data: result.data,
    meta: {
      current_page: result.page,
      last_page: result.lastPage,
      per_page: perPage,
      total: result.total,
    },
  });
});

// GET /listings/:slug — full listing detail
// GET /listings/price-history/trend — monthly average for imported categories
router.get('/price-history/trend', async (c) => {
  const db = (await import('../config/database.js')).getDb;
  const d = await db();
  const { rows } = await d.query(
    `SELECT to_char(date_trunc('month', e.recorded_at), 'YYYY-MM') AS month,
            ROUND(AVG(e.price) / 10)::bigint AS price
       FROM listing_price_events e
       JOIN listings l ON l.id = e.listing_id
       JOIN categories c ON c.id = l.category_id
      WHERE c.slug LIKE 'imported-%' AND l.deleted_at IS NULL
      GROUP BY 1
      ORDER BY 1 ASC
      LIMIT 36`,
  );
  return c.json({
    success: true,
    data: (rows as { month: string; price: string }[]).map((row) => ({
      date: row.month,
      price: Number(row.price),
    })),
  });
});

// GET /listings/:id/price-history — price events for one listing (Toman)
router.get('/:id/price-history', async (c) => {
  const id = parseInt(c.req.param('id') || '', 10);
  if (!id) throw AppError.notFound('Listing not found');
  const listing = await listingRepo.findById(id);
  if (!listing) throw AppError.notFound('Listing not found');
  const db = (await import('../config/database.js')).getDb;
  const d = await db();
  const { rows } = await d.query(
    `SELECT price, recorded_at
       FROM listing_price_events
      WHERE listing_id = $1
      ORDER BY recorded_at ASC
      LIMIT 120`,
    [id],
  );
  const data = (rows as { price: string; recorded_at: string }[]).map((row) => ({
    date: new Date(row.recorded_at).toISOString().slice(0, 10),
    price: Math.floor(Number(row.price) / 10),
  }));
  if (data.length === 0 && listing.price > 0) {
    data.push({
      date: (listing.published_at ? new Date(listing.published_at) : new Date()).toISOString().slice(0, 10),
      price: Math.floor(listing.price / 10),
    });
  }
  return c.json({ success: true, data });
});

router.get('/:slug', optionalAuth(), async (c) => {
  const slug = c.req.param('slug');
  if (!slug) throw AppError.notFound('Listing not found');

  const user = c.get('user');
  const cacheKey = `listing:${slug}`;
  const cached = cache.get(cacheKey);
  if (cached) return c.json({ success: true, data: cached });

  const listing = await listingRepo.findBySlug(slug);
  if (!listing) throw AppError.notFound('Listing not found');
  if (
    listing.status !== 'published'
    && (!user || (user.id !== listing.user_id && user.role !== 'admin'))
  ) {
    throw AppError.notFound('Listing not found');
  }

  const [attributes, images] = await Promise.all([
    listingRepo.findAttributes(listing.id),
    listingRepo.findImages(listing.id),
  ]);

  const result = { ...listing, attributes, images };
  // Cache only public listings; drafts depend on the authenticated viewer.
  if (listing.status === 'published') cache.set(cacheKey, result, 15000);

  listingRepo.incrementViews(listing.id).catch(() => {});

  return c.json({ success: true, data: result });
});

// POST /listings — create draft (phone gate)
router.post('/', auth(), rateLimiter('publishListing'), zValidator('json', createListingSchema), async (c) => {
  const body = c.req.valid('json');
  const user = c.get('user');

  permissionService.requireCapability('listing:publish', user);

  const category = await categoryRepo.findById(body.category_id);
  if (!category) throw AppError.notFound('Category not found');

  // Enforce the plan's active-listing limit for dealer/store accounts.
  const { getDb: getDbForLimit } = await import('../config/database.js');
  const limitDb = await getDbForLimit();
  const { rows: limitRows } = await limitDb.query(
    `SELECT listings_limit FROM dealer_profiles WHERE user_id = $1
     UNION ALL
     SELECT listings_limit FROM store_profiles WHERE user_id = $1
     LIMIT 1`,
    [user.id],
  );
  const listingsLimit = (limitRows[0] as { listings_limit?: number } | undefined)?.listings_limit;
  if (typeof listingsLimit === 'number') {
    const { rows: countRows } = await limitDb.query(
      `SELECT COUNT(*)::int AS count FROM listings
        WHERE user_id = $1 AND deleted_at IS NULL AND status IN ('draft','pending','published')`,
      [user.id],
    );
    if ((countRows[0] as { count: number }).count >= listingsLimit) {
      throw AppError.forbidden('Listing limit reached for your current plan');
    }
  } else {
    const { rows: settingsRows } = await limitDb.query(
      'SELECT max_listings_per_user FROM app_settings ORDER BY id ASC LIMIT 1',
    );
    const globalLimit = (settingsRows[0] as { max_listings_per_user?: number } | undefined)?.max_listings_per_user;
    if (typeof globalLimit === 'number') {
      const { rows: countRows } = await limitDb.query(
        `SELECT COUNT(*)::int AS count FROM listings
          WHERE user_id = $1 AND deleted_at IS NULL AND status IN ('draft','pending','published')`,
        [user.id],
      );
      if ((countRows[0] as { count: number }).count >= globalLimit) {
        throw AppError.forbidden('Listing limit reached');
      }
    }
  }

  const baseSlug = generateSlug(body.title);
  const slug = await ensureUniqueSlug(baseSlug);

  const listing = await listingRepo.createWithRelations(
    {
      user_id: user.id,
      category_id: body.category_id,
      vehicle_model_id: body.vehicleModelId,
      vehicle_variant_id: body.vehicleVariantId ?? null,
      year: body.year ?? null,
      mileage: body.mileage ?? null,
      title: body.title,
      slug,
      description: body.description,
      price: body.price,
      price_type: body.price_type || 'fixed',
      province_id: body.province_id ?? null,
      city_id: body.city_id ?? null,
    },
    body.attributes,
    body.images,
  );

  await outboxWriter.write({
    aggregateType: 'listing', aggregateId: String(listing.id),
    eventType: 'listing.created',
    payload: { listingId: listing.id, userId: user.id, title: listing.title },
    metadata: {},
  });

  return c.json({ success: true, data: listing }, 201);
});

// PUT /listings/:id — update listing
router.put('/:id', auth(), zValidator('json', updateListingSchema), async (c) => {
  const id = parseInt(c.req.param('id')!, 10);
  const body = c.req.valid('json');
  const user = c.get('user');

  const listing = await listingRepo.findById(id);
  if (!listing) throw AppError.notFound('Listing not found');
  if (listing.user_id !== user.id) throw AppError.forbidden('You can only edit your own listings');

  const updateData = body.price === null ? { ...body, price: 0 } : body;
  const updated = await listingRepo.updateWithRelations(id, updateData, body.attributes);
  if (Array.isArray(body.images)) {
    await listingRepo.replaceImages(id, body.images);
  }

  cache.invalidate(`listing:${listing.slug}`);
  cache.invalidatePattern('listings:');

  await outboxWriter.write({
    aggregateType: 'listing', aggregateId: String(id),
    eventType: 'listing.updated',
    payload: { listingId: id, userId: user.id },
    metadata: {},
  });

  return c.json({ success: true, data: updated });
});

// DELETE /listings/:id — soft delete
router.delete('/:id', auth(), async (c) => {
  const id = parseInt(c.req.param('id')!, 10);
  const user = c.get('user');

  const listing = await listingRepo.findById(id);
  if (!listing) throw AppError.notFound('Listing not found');
  if (listing.user_id !== user.id && user.role !== 'admin') {
    throw AppError.forbidden('You can only delete your own listings');
  }

  const images = await listingRepo.findImages(id);
  await Promise.allSettled(images.map((img) => deleteMediaFile(img.url)));
  await listingRepo.softDelete(id);

  cache.invalidate(`listing:${listing.slug}`);
  cache.invalidatePattern('listings:');

  await outboxWriter.write({
    aggregateType: 'listing', aggregateId: String(id),
    eventType: 'listing.deleted',
    payload: { listingId: id, userId: user.id },
    metadata: {},
  });

  return c.json({ success: true, data: null });
});

// PATCH /listings/:id — status actions (submit, sold, renew, approve, reject)
router.patch('/:id', auth(), zValidator('json', actionSchema), async (c) => {
  const id = parseInt(c.req.param('id'), 10);
  const { action, reason } = c.req.valid('json');
  const user = c.get('user');

  const listing = await listingRepo.findById(id);
  if (!listing) throw AppError.notFound('Listing not found');

  let updated;

  switch (action) {
    case 'submit': {
      permissionService.requireCapability('listing:submit', user);
      if (listing.user_id !== user.id) throw AppError.forbidden('You can only submit your own listings');
      if (listing.status !== 'draft') throw AppError.validation('Only draft listings can be submitted');
      updated = await listingRepo.updateStatus(id, 'pending');
      await outboxWriter.write({
        aggregateType: 'listing', aggregateId: String(id),
        eventType: 'listing.submitted',
        payload: { listingId: id, userId: user.id, oldStatus: listing.status, newStatus: 'pending' },
        metadata: {},
      });
      break;
    }
    case 'sold': {
      if (listing.user_id !== user.id) throw AppError.forbidden('You can only mark your own listings as sold');
      if (listing.status !== 'published') throw AppError.validation('Only published listings can be marked as sold');
      updated = await listingRepo.updateStatus(id, 'sold');
      await outboxWriter.write({
        aggregateType: 'listing', aggregateId: String(id),
        eventType: 'listing.sold',
        payload: { listingId: id, userId: user.id, oldStatus: listing.status, newStatus: 'sold' },
        metadata: {},
      });
      break;
    }
    case 'renew': {
      if (listing.user_id !== user.id) throw AppError.forbidden('You can only renew your own listings');
      if (listing.status !== 'published' && listing.status !== 'sold') {
        throw AppError.validation('Only published or sold listings can be renewed');
      }
      const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
      updated = await listingRepo.updateStatus(id, 'published', {
        published_at: new Date().toISOString(),
        expires_at: expiresAt,
      });
      await outboxWriter.write({
        aggregateType: 'listing', aggregateId: String(id),
        eventType: 'listing.renewed',
        payload: { listingId: id, userId: user.id, oldStatus: listing.status, newStatus: 'published' },
        metadata: {},
      });
      break;
    }
    case 'approve': {
      if (user.role !== 'admin') throw AppError.forbidden('Admin access required');
      if (listing.status !== 'pending') throw AppError.validation('Only pending listings can be approved');
      const now2 = new Date().toISOString();
      const expiresAt2 = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
      updated = await listingRepo.updateStatus(id, 'published', {
        published_at: now2,
        expires_at: expiresAt2,
      });
      await outboxWriter.write({
        aggregateType: 'listing', aggregateId: String(id),
        eventType: 'listing.approved',
        payload: { listingId: id, userId: user.id, oldStatus: listing.status, newStatus: 'published' },
        metadata: {},
      });
      break;
    }
    case 'reject': {
      if (user.role !== 'admin') throw AppError.forbidden('Admin access required');
      if (listing.status !== 'pending') throw AppError.validation('Only pending listings can be rejected');
      updated = await listingRepo.updateStatus(id, 'rejected', {
        rejection_reason: reason ?? '',
      });
      await outboxWriter.write({
        aggregateType: 'listing', aggregateId: String(id),
        eventType: 'listing.rejected',
        payload: { listingId: id, userId: user.id, oldStatus: listing.status, newStatus: 'rejected' },
        metadata: {},
      });
      break;
    }
  }

  cache.invalidate(`listing:${listing.slug}`);
  cache.invalidatePattern('listings:');

  return c.json({ success: true, data: updated });
});

// POST /listings/:id/favorite — toggle favorite
router.post('/:id/favorite', auth(), async (c) => {
  const listingId = parseInt(c.req.param('id')!, 10);
  const result = await favoriteRepo.toggle(c.get('user').id, listingId);
  return c.json({ success: true, data: result }, result.favorited ? 201 : 200);
});

// POST /listings/:id/report — report listing
router.post('/:id/report', auth(), zValidator('json', z.object({
  reason: z.string().max(100).optional(),
  description: z.string().max(2000).optional(),
})), async (c) => {
  const listingId = parseInt(c.req.param('id')!, 10);
  const userId = c.get('user').id;
  const body = c.req.valid('json');

  const db = (await import('../config/database.js')).getDb;
  const d = await db();
  await d.query(
    'INSERT INTO reports (user_id, listing_id, reason, description) VALUES ($1, $2, $3, $4)',
    [userId, listingId, body.reason ?? null, body.description ?? null],
  );

  return c.json({ success: true, data: { reported: true } }, 201);
});

// GET /listings/:id/stats — listing stats (views, messages, favorites)
// GET /listings/:id/health — public service history and health score
router.get('/:id/health', async (c) => {
  const id = parseInt(c.req.param('id') || '', 10);
  if (!id) throw AppError.notFound('Listing not found');
  const listing = await listingRepo.findById(id);
  if (!listing) throw AppError.notFound('Listing not found');
  const db = (await import('../config/database.js')).getDb;
  const d = await db();
  const { rows } = await d.query(
    'SELECT * FROM listing_service_records WHERE listing_id = $1 ORDER BY service_date DESC, id DESC LIMIT 100',
    [id],
  );
  const records = (rows as Record<string, unknown>[]).map(mapHealthRecord);
  return c.json({ success: true, data: { records, score: healthScore(records) } });
});

// POST /listings/:id/health — owner records a service event
router.post('/:id/health', auth(), zValidator('json', healthLogSchema), async (c) => {
  const id = parseInt(c.req.param('id') || '', 10);
  const listing = await listingRepo.findById(id);
  if (!listing) throw AppError.notFound('Listing not found');
  if (listing.user_id !== c.get('user').id && c.get('user').role !== 'admin') {
    throw AppError.forbidden('You can only add service history to your own listing');
  }
  const body = c.req.valid('json');
  const db = (await import('../config/database.js')).getDb;
  const d = await db();
  const { rows } = await d.query(
    `INSERT INTO listing_service_records
       (listing_id, user_id, type, title, description, service_date, mileage, cost, workshop, documents)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
    [id, c.get('user').id, body.type, body.title, body.description, body.date, body.mileage ?? null, body.cost ?? 0, body.workshop ?? '', JSON.stringify(body.documents ?? [])],
  );
  return c.json({ success: true, data: mapHealthRecord(rows[0] as Record<string, unknown>) }, 201);
});

router.get('/:id/stats', auth(), async (c) => {
  const id = parseInt(c.req.param('id')!, 10);
  const listing = await listingRepo.findById(id);
  if (!listing) throw AppError.notFound('Listing not found');

  const user = c.get('user');
  if (listing.user_id !== user.id && user.role !== 'admin') {
    throw AppError.forbidden('You do not have permission to view this listing\'s stats');
  }

  const db = (await import('../config/database.js')).getDb;
  const d = await db();

  const { rows: dailyViews } = await d.query(
    `SELECT date, views FROM listing_views_daily WHERE listing_id = $1 AND date >= CURRENT_DATE - 90 ORDER BY date`,
    [id],
  );

   const { rows: msgCount } = await d.query(
     `SELECT COUNT(*) as count FROM messages m
      JOIN conversations c ON m.conversation_id = c.id
      WHERE c.listing_id = $1`,
     [id],
   );

   const { rows: favCount } = await d.query(
     `SELECT COUNT(*) as count FROM favorites WHERE listing_id = $1`,
     [id],
   );

   const msgRow = msgCount[0] as { count: string } | undefined;
   const favRow = favCount[0] as { count: string } | undefined;

   return c.json({
     success: true,
     data: {
       total_views: listing.views,
       total_messages: parseInt(msgRow?.count || '0', 10),
       total_favorites: parseInt(favRow?.count || '0', 10),
       daily_views: dailyViews,
     },
   });
});

export { router as listingRouter };
