import { Hono } from 'hono';
import { z } from 'zod';
import { zValidator } from '@hono/zod-validator';
import { storeController } from '../container.js';
import { partsController } from '../domain/presentation/parts/PartsController.js';
import { auth } from '../middleware/auth.js';
import { getDb } from '../config/database.js';
import { AppError } from '../errors.js';

const router = new Hono();

const addInventorySchema = z.object({
  partId: z.number().int().positive(),
  price: z.number().int().min(0),
  stockCount: z.number().int().min(0),
  notes: z.string().max(1000).optional(),
});

const updateInventorySchema = z.object({
  price: z.number().int().min(0).optional(),
  stockCount: z.number().int().min(0).optional(),
  status: z.enum(['active', 'inactive', 'out_of_stock']).optional(),
  notes: z.string().max(1000).optional(),
});

// Public profile fields only. status/admin_note/approved_at are admin-owned.
const updateStoreProfileSchema = z.object({
  store_name: z.string().min(1).max(200).optional(),
  store_slug: z.string().min(1).max(200).regex(/^[a-z0-9-]+$/).optional(),
  description: z.string().max(2000).optional(),
  address: z.string().max(500).optional(),
  phone: z.string().max(20).optional(),
  logo: z.string().max(1000).optional(),
  cover_image: z.string().max(1000).optional(),
  documents: z.array(z.string().max(1000)).max(20).optional(),
}).strict();

// Register store profile
router.post('/register', auth('store'), (c) => partsController.registerStore(c));

// Store profile
router.get('/profile', auth('store'), (c) => partsController.getMyProfile(c));
router.put('/profile', auth('store'), zValidator('json', updateStoreProfileSchema), (c) => partsController.updateMyProfile(c));

// Inventory CRUD
router.get('/inventory', auth('store'), (c) => storeController.listInventory(c));
router.post('/inventory', auth('store'), zValidator('json', addInventorySchema), (c) => storeController.addInventory(c));
router.put('/inventory/:id', auth('store'), zValidator('json', updateInventorySchema), (c) => storeController.updateInventory(c));
router.delete('/inventory/:id', auth('store'), (c) => storeController.deleteInventory(c));
router.get('/inventory/stats', auth('store'), (c) => storeController.inventoryStats(c));

// Parts suggestions
router.post('/suggestions', auth('store'), (c) => partsController.createSuggestion(c));
router.get('/suggestions', auth('store'), (c) => partsController.getMySuggestions(c));

// Stats & subscription (shared with dealer service)
router.get('/stats', auth('store'), (c) => storeController.stats(c));
router.get('/subscription', auth('store'), (c) => storeController.subscription(c));

// Store orders. Buyers create an order from a store; the store owner manages it.
const orderItemSchema = z.object({
  partId: z.number().int().positive(),
  quantity: z.number().int().min(1).max(99),
});

function mapOrder(row: Record<string, unknown>) {
  return {
    id: Number(row.id),
    storeId: row.store_id,
    storeName: row.store_name ?? '',
    buyerId: row.buyer_id,
    buyerName: row.buyer_name ?? '',
    items: row.items ?? [],
    total: Number(row.total ?? 0),
    status: row.status,
    notes: row.notes ?? '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const ORDER_SELECT = `SELECT o.*, s.name AS store_name, b.name AS buyer_name
  FROM store_orders o
  LEFT JOIN users s ON s.id = o.store_id
  LEFT JOIN users b ON b.id = o.buyer_id`;

router.get('/orders', auth('store'), async (c) => {
  const db = await getDb();
  const { rows } = await db.query(
    `${ORDER_SELECT} WHERE o.store_id = $1 ORDER BY o.created_at DESC LIMIT 200`,
    [c.get('user').id],
  );
  return c.json({ success: true, data: (rows as Record<string, unknown>[]).map(mapOrder) });
});

router.get('/orders/:id', auth(), async (c) => {
  const db = await getDb();
  const user = c.get('user');
  const { rows } = await db.query(
    `${ORDER_SELECT} WHERE o.id = $1 AND (o.store_id = $2 OR o.buyer_id = $2)`,
    [c.req.param('id'), user.id],
  );
  if (!rows[0]) return c.json({ success: false, error: { message: 'Order not found' } }, 404);
  return c.json({ success: true, data: mapOrder(rows[0] as Record<string, unknown>) });
});

router.post('/orders', auth(), zValidator('json', z.object({
  storeId: z.string().uuid(),
  items: z.array(orderItemSchema).min(1).max(50),
  notes: z.string().max(2000).optional(),
})), async (c) => {
  const body = c.req.valid('json');
  const db = await getDb();
  const store = await db.query(
    `SELECT user_id FROM store_profiles WHERE user_id = $1 AND status = 'approved'`,
    [body.storeId],
  );
  if (!store.rows[0]) throw AppError.notFound('Store not found');
  if (body.storeId === c.get('user').id) throw AppError.validation('You cannot order from yourself');

  const partIds = body.items.map((item) => item.partId);
  const prices = await db.query(
    `SELECT part_id, price FROM store_inventory WHERE store_id = $1 AND part_id = ANY($2::bigint[])`,
    [body.storeId, partIds],
  );
  const priceMap = new Map<number, number>(
    (prices.rows as { part_id: number; price: number }[]).map((row) => [Number(row.part_id), Number(row.price)]),
  );
  if (priceMap.size !== new Set(partIds).size) {
    throw AppError.validation('One or more parts are not available in this store');
  }
  const total = body.items.reduce(
    (sum, item) => sum + (priceMap.get(item.partId) ?? 0) * item.quantity,
    0,
  );
  const inserted = await db.query(
    `INSERT INTO store_orders (store_id, buyer_id, items, total, notes)
     VALUES ($1, $2, $3, $4, $5) RETURNING id`,
    [body.storeId, c.get('user').id, JSON.stringify(body.items), total, body.notes ?? ''],
  );
  const insertedId = (inserted.rows[0] as { id: number }).id;
  const { rows } = await db.query(
    `${ORDER_SELECT} WHERE o.id = $1`,
    [insertedId],
  );
  return c.json({ success: true, data: mapOrder(rows[0] as Record<string, unknown>) }, 201);
});

router.patch('/orders/:id', auth('store'), zValidator('json', z.object({
  status: z.enum(['pending', 'confirmed', 'preparing', 'shipped', 'delivered', 'cancelled']),
  notes: z.string().max(2000).optional(),
})), async (c) => {
  const body = c.req.valid('json');
  const db = await getDb();
  const updated = await db.query(
    `UPDATE store_orders SET status = $1, notes = COALESCE($2, notes), updated_at = NOW()
      WHERE id = $3 AND store_id = $4 RETURNING id`,
    [body.status, body.notes ?? null, c.req.param('id'), c.get('user').id],
  );
  if (!updated.rows[0]) return c.json({ success: false, error: { message: 'Order not found' } }, 404);
  const updatedId = (updated.rows[0] as { id: number }).id;
  const { rows } = await db.query(`${ORDER_SELECT} WHERE o.id = $1`, [updatedId]);
  return c.json({ success: true, data: mapOrder(rows[0] as Record<string, unknown>) });
});

export { router as storeRouter };
