import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { getDb } from '../config/database.js';
import { auth } from '../middleware/auth.js';
import { AppError } from '../errors.js';
import { generateSlug as baseGenerateSlug } from '../utils/slug.js';

const router = new Hono();

const createTenderSchema = z.object({
  title: z.string().min(1).max(200),
  description: z.string().max(5000).optional(),
  category: z.string().optional(),
  type: z.enum(['rental', 'purchase', 'contract']).optional(),
  quantity: z.number().int().positive().max(1000).optional(),
  duration: z.string().max(100).optional(),
  province_id: z.number().int().positive().optional(),
  city_id: z.number().int().positive().optional(),
  budget_min: z.number().int().min(0).optional(),
  budget_max: z.number().int().min(0).optional(),
  budget: z.number().int().min(0).optional(),
  deadline: z.string().datetime(),
});

const bidSchema = z.object({
  amount: z.number().int().positive(),
  description: z.string().max(2000).optional(),
});

function generateSlug(title: string): string {
  return baseGenerateSlug(title) || 'tender';
}

function mapTender(row: Record<string, unknown>, bids: Record<string, unknown>[] = []) {
  const budget = Number(row.budget ?? 0);
  const category = typeof row.category === 'string' ? row.category : '';
  const type = ['rental', 'purchase', 'contract'].includes(String(row.type ?? ''))
    ? String(row.type)
    : ['rental', 'purchase', 'contract'].includes(category) ? category : 'contract';
  return {
    id: Number(row.id),
    userId: row.user_id,
    userName: row.user_name ?? '',
    title: row.title,
    description: row.description ?? '',
    machineType: category || 'نامشخص',
    quantity: Number(row.quantity ?? 1),
    duration: String(row.duration ?? ''),
    budgetMin: Number(row.budget_min ?? budget),
    budgetMax: Number(row.budget_max ?? budget),
    provinceId: Number(row.province_id ?? 0),
    provinceName: row.province_name ?? '',
    status: row.status,
    type,
    createdAt: row.created_at,
    deadline: row.deadline,
    views: row.views ?? 0,
    bids: bids.map((bid) => ({
      id: Number(bid.id),
      tenderId: Number(bid.tender_id),
      dealerId: bid.user_id,
      dealerName: bid.dealer_name ?? '',
      dealerBusiness: '',
      amount: Number(bid.amount ?? 0),
      description: bid.description ?? '',
      status: bid.status ?? 'pending',
      createdAt: bid.created_at,
    })),
  };
}

// GET /tenders — open tenders
router.get('/', async (c) => {
  const db = await getDb();
  const { rows } = await db.query(
    `SELECT t.*, u.name as user_name, p.name as province_name
     FROM tenders t
     LEFT JOIN users u ON u.id = t.user_id
     LEFT JOIN provinces p ON p.id = t.province_id
     WHERE t.status = 'open' AND t.deadline > NOW()
     ORDER BY t.created_at DESC`,
  );
  return c.json({ success: true, data: (rows as Record<string, unknown>[]).map((row) => mapTender(row)) });
});

// GET /tenders/:slug — tender detail (accepts numeric id too)
router.get('/:slug', async (c) => {
  const db = await getDb();
  const key = c.req.param('slug');
  const { rows } = await db.query(
    `SELECT t.*, u.name as user_name, p.name as province_name
     FROM tenders t
     LEFT JOIN users u ON u.id = t.user_id
     LEFT JOIN provinces p ON p.id = t.province_id
     WHERE t.slug = $1 OR t.id::text = $1`,
    [key],
  );
  const tender = rows[0] as Record<string, unknown> | undefined;
  if (!tender) throw AppError.notFound('Tender not found');

  await db.query('UPDATE tenders SET views = views + 1 WHERE id = $1', [tender.id]);

  const { rows: bids } = await db.query(
    `SELECT b.*, u.name AS dealer_name
       FROM tender_bids b
       JOIN users u ON u.id = b.user_id
      WHERE b.tender_id = $1
      ORDER BY b.amount ASC`,
    [tender.id],
  );

  return c.json({ success: true, data: mapTender(tender, bids as Record<string, unknown>[]) });
});

// POST /tenders — create tender (auth)
router.post('/', auth(), zValidator('json', createTenderSchema), async (c) => {
  const body = c.req.valid('json');
  const slug = generateSlug(body.title);

  const db = await getDb();
  const { rows } = await db.query(
    `INSERT INTO tenders (user_id, title, slug, description, category, type, quantity, duration,
                          province_id, city_id, budget, budget_min, budget_max, deadline)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14) RETURNING *`,
    [c.get('user').id, body.title, slug, body.description ?? '', body.category ?? null,
     body.type ?? 'contract', body.quantity ?? 1, body.duration ?? '',
     body.province_id ?? null, body.city_id ?? null, body.budget_max ?? body.budget ?? 0,
     body.budget_min ?? body.budget ?? 0, body.budget_max ?? body.budget ?? 0, body.deadline],
  );
  return c.json({ success: true, data: mapTender(rows[0] as Record<string, unknown>) }, 201);
});

// POST /tenders/:id/bid — place bid (auth)
router.post('/:id/bid', auth(), zValidator('json', bidSchema), async (c) => {
  const tenderId = parseInt(c.req.param('id') || '', 10);

  const db = await getDb();
  const { rows: tenders } = await db.query('SELECT * FROM tenders WHERE id = $1', [tenderId]);
  const tender = tenders[0] as { status: string; user_id: string } | undefined;
  if (!tender) throw AppError.notFound('Tender not found');
  if (tender.status !== 'open') throw AppError.validation('Tender is not open for bids');
  if (tender.user_id === c.get('user').id) throw AppError.validation('You cannot bid on your own tender');

  const body = c.req.valid('json');

  const { rows: existingBids } = await db.query(
    `SELECT id FROM tender_bids WHERE tender_id = $1 AND user_id = $2 AND status != 'cancelled'`,
    [tenderId, c.get('user').id],
  );
  if (existingBids[0]) {
    throw AppError.badRequest('You have already placed a bid');
  }

  const { rows } = await db.query(
    `INSERT INTO tender_bids (tender_id, user_id, amount, description) VALUES ($1, $2, $3, $4) RETURNING *`,
    [tenderId, c.get('user').id, body.amount, body.description ?? ''],
  );
  return c.json({ success: true, data: rows[0] }, 201);
});

// PATCH /tenders/:id/close — owner closes an open tender
router.patch('/:id/close', auth(), async (c) => {
  const id = parseInt(c.req.param('id') || '', 10);
  const db = await getDb();
  const { rows } = await db.query(
    `UPDATE tenders SET status = 'closed', updated_at = NOW()
      WHERE id = $1 AND user_id = $2 AND status = 'open' RETURNING id`,
    [id, c.get('user').id],
  );
  if (!rows[0]) throw AppError.notFound('Tender not found or not owned by you');
  return c.json({ success: true, data: { id, status: 'closed' } });
});

// PATCH /tenders/:id/bids/:bidId — owner accepts/rejects a bid
router.patch('/:id/bids/:bidId', auth(), zValidator('json', z.object({
  status: z.enum(['accepted', 'rejected']),
})), async (c) => {
  const tenderId = parseInt(c.req.param('id'), 10);
  const bidId = parseInt(c.req.param('bidId') || '', 10);
  const { status } = c.req.valid('json');
  const db = await getDb();
  const owned = await db.query('SELECT id FROM tenders WHERE id = $1 AND user_id = $2', [tenderId, c.get('user').id]);
  if (!owned.rows[0]) throw AppError.forbidden('Only the tender owner can manage bids');
  const { rows } = await db.query(
    `UPDATE tender_bids SET status = $1 WHERE id = $2 AND tender_id = $3 RETURNING *`,
    [status, bidId, tenderId],
  );
  if (!rows[0]) throw AppError.notFound('Bid not found');
  return c.json({ success: true, data: rows[0] });
});

export { router as tenderRouter };
