import { Hono } from 'hono';
import { z } from 'zod';
import { zValidator } from '@hono/zod-validator';
import { dealerController } from '../container.js';
import { auth } from '../middleware/auth.js';
import { rateLimiter } from '../middleware/rateLimiter.js';

const router = new Hono();

const upgradeSchema = z.object({
  role: z.enum(['dealer', 'agency', 'store']),
  business_name: z.string().min(1, 'Business name is required').max(200),
  dealer_code: z.string().optional(),
  business_address: z.string().optional(),
  business_description: z.string().optional(),
});

router.post('/upgrade', auth(), rateLimiter('dealer:upgrade'), zValidator('json', upgradeSchema), (c) => dealerController.upgrade(c));
router.get('/stats', auth('dealer', 'agency', 'store'), (c) => dealerController.stats(c));
// Open to any authenticated user: everyone may view/buy subscription plans.
router.get('/subscription', auth(), (c) => dealerController.subscription(c));

export { router as accountRouter };

const dashboardRouter = new Hono();

function mapFleetVehicle(row: Record<string, unknown>) {
  return {
    id: Number(row.id),
    name: row.name,
    type: row.type,
    brand: row.brand,
    model: row.model,
    year: Number(row.year),
    plateNumber: row.plate_number,
    vin: row.vin,
    status: row.status,
    location: row.location ?? {},
    fuelConsumption: Number(row.fuel_consumption),
    lastService: row.last_service,
    nextService: row.next_service,
    insuranceExpiry: row.insurance_expiry,
    inspectionExpiry: row.inspection_expiry,
    purchaseDate: row.purchase_date,
    purchasePrice: Number(row.purchase_price),
    currentValue: Number(row.current_value),
    totalHours: Number(row.total_hours),
    totalMileage: Number(row.total_mileage),
    monthlyFuelData: row.monthly_fuel_data ?? [],
    serviceHistory: row.service_history ?? [],
  };
}

dashboardRouter.get('/fleet', auth('dealer', 'agency'), async (c) => {
  const { getDb } = await import('../config/database.js');
  const db = await getDb();
  const { rows } = await db.query(
    'SELECT * FROM fleet_vehicles WHERE user_id = $1 ORDER BY created_at DESC',
    [c.get('user').id],
  );
  return c.json({ success: true, data: (rows as Record<string, unknown>[]).map(mapFleetVehicle) });
});

dashboardRouter.get('/fleet/:id', auth('dealer', 'agency'), async (c) => {
  const { getDb } = await import('../config/database.js');
  const db = await getDb();
  const { rows } = await db.query(
    'SELECT * FROM fleet_vehicles WHERE id = $1 AND user_id = $2',
    [c.req.param('id'), c.get('user').id],
  );
  if (!rows[0]) return c.json({ success: false, error: { message: 'Vehicle not found' } }, 404);
  return c.json({ success: true, data: mapFleetVehicle(rows[0] as Record<string, unknown>) });
});

const fleetSchema = z.object({
  name: z.string().min(1).max(200),
  type: z.string().max(100).optional().default(''),
  brand: z.string().max(100).optional().default(''),
  model: z.string().max(100).optional().default(''),
  year: z.number().int().min(0).max(1500).optional().default(0),
  plateNumber: z.string().max(50).optional().default(''),
  vin: z.string().max(50).optional().default(''),
  status: z.enum(['active', 'maintenance', 'idle', 'sold']).optional().default('active'),
  location: z.record(z.string(), z.unknown()).optional().default({}),
  fuelConsumption: z.number().min(0).optional().default(0),
  lastService: z.string().max(50).optional().default(''),
  nextService: z.string().max(50).optional().default(''),
  insuranceExpiry: z.string().max(50).optional().default(''),
  inspectionExpiry: z.string().max(50).optional().default(''),
  purchaseDate: z.string().max(50).optional().default(''),
  purchasePrice: z.number().int().min(0).optional().default(0),
  currentValue: z.number().int().min(0).optional().default(0),
  totalHours: z.number().int().min(0).optional().default(0),
  totalMileage: z.number().int().min(0).optional().default(0),
  monthlyFuelData: z.array(z.unknown()).optional().default([]),
  serviceHistory: z.array(z.unknown()).optional().default([]),
});

dashboardRouter.post('/fleet', auth('dealer', 'agency'), zValidator('json', fleetSchema), async (c) => {
  const body = c.req.valid('json');
  const { getDb } = await import('../config/database.js');
  const db = await getDb();
  const { rows } = await db.query(
    `INSERT INTO fleet_vehicles
       (user_id, name, type, brand, model, year, plate_number, vin, status, location,
        fuel_consumption, last_service, next_service, insurance_expiry, inspection_expiry,
        purchase_date, purchase_price, current_value, total_hours, total_mileage,
        monthly_fuel_data, service_history)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22)
     RETURNING *`,
    [
      c.get('user').id, body.name, body.type, body.brand, body.model, body.year,
      body.plateNumber, body.vin, body.status, JSON.stringify(body.location),
      body.fuelConsumption, body.lastService, body.nextService, body.insuranceExpiry,
      body.inspectionExpiry, body.purchaseDate, body.purchasePrice, body.currentValue,
      body.totalHours, body.totalMileage, JSON.stringify(body.monthlyFuelData),
      JSON.stringify(body.serviceHistory),
    ],
  );
  return c.json({ success: true, data: mapFleetVehicle(rows[0] as Record<string, unknown>) }, 201);
});

dashboardRouter.put('/fleet/:id', auth('dealer', 'agency'), zValidator('json', fleetSchema.partial()), async (c) => {
  const body = c.req.valid('json');
  const COLUMNS: Record<string, string> = {
    name: 'name', type: 'type', brand: 'brand', model: 'model', year: 'year',
    plateNumber: 'plate_number', vin: 'vin', status: 'status', location: 'location',
    fuelConsumption: 'fuel_consumption', lastService: 'last_service', nextService: 'next_service',
    insuranceExpiry: 'insurance_expiry', inspectionExpiry: 'inspection_expiry',
    purchaseDate: 'purchase_date', purchasePrice: 'purchase_price', currentValue: 'current_value',
    totalHours: 'total_hours', totalMileage: 'total_mileage',
    monthlyFuelData: 'monthly_fuel_data', serviceHistory: 'service_history',
  };
  const fields: string[] = [];
  const values: unknown[] = [];
  let idx = 1;
  for (const [key, value] of Object.entries(body)) {
    const column = COLUMNS[key];
    if (value === undefined || !column) continue;
    fields.push(`${column} = $${idx++}`);
    values.push((key === 'location' || key === 'monthlyFuelData' || key === 'serviceHistory') ? JSON.stringify(value) : value);
  }
  if (!fields.length) return c.json({ success: false, error: { message: 'No fields to update' } }, 422);
  values.push(c.req.param('id'), c.get('user').id);
  const { getDb } = await import('../config/database.js');
  const db = await getDb();
  const { rows } = await db.query(
    `UPDATE fleet_vehicles SET ${fields.join(', ')}, updated_at = NOW()
      WHERE id = $${idx} AND user_id = $${idx + 1} RETURNING *`,
    values,
  );
  if (!rows[0]) return c.json({ success: false, error: { message: 'Vehicle not found' } }, 404);
  return c.json({ success: true, data: mapFleetVehicle(rows[0] as Record<string, unknown>) });
});

dashboardRouter.delete('/fleet/:id', auth('dealer', 'agency'), async (c) => {
  const { getDb } = await import('../config/database.js');
  const db = await getDb();
  const { rowCount } = await db.query(
    'DELETE FROM fleet_vehicles WHERE id = $1 AND user_id = $2',
    [c.req.param('id'), c.get('user').id],
  );
  if (!rowCount) return c.json({ success: false, error: { message: 'Vehicle not found' } }, 404);
  return c.json({ success: true, data: null });
});

dashboardRouter.get('/listings', auth('dealer', 'agency', 'store'), (c) => dealerController.myListings(c));
dashboardRouter.get('/stats', auth('dealer', 'agency', 'store'), (c) => dealerController.stats(c));
// Frontend uses /dealer/subscription; keep /account/subscription for the
// public pricing flow.
dashboardRouter.get('/subscription', auth(), (c) => dealerController.subscription(c));
export { dashboardRouter as dealerDashboardRouter };

const publicRouter = new Hono();
publicRouter.get('/:id/profile', (c) => dealerController.getPublicProfile(c));
publicRouter.get('/:id/reviews', (c) => dealerController.listReviews(c));
publicRouter.post('/:id/reviews', auth(), (c) => dealerController.addReview(c));
publicRouter.get('/:id', (c) => dealerController.getPublicProfile(c));
export { publicRouter as dealerPublicRouter };
