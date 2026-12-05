import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import {
  estimateValuation,
  getCurrentImportQuote,
  getCurrentTco,
  getDecisionMeta,
  getMarketOverview,
  getMatches,
} from '../domain/services/decision/index.js';

const router = new Hono();

const marketQuerySchema = z.object({
  category: z.string().min(1).optional(),
  province: z.string().min(1).optional(),
  range: z.coerce.number().int().min(1).max(24).default(12),
});

const valuationSchema = z.object({
  categorySlug: z.string().min(1).optional(),
  modelId: z.number().int().positive(),
  year: z.number().int().min(1300).max(1500).optional(),
  mileage: z.number().int().min(0).max(2_000_000).optional(),
  condition: z.enum(['excellent', 'good', 'fair', 'needs_work']).optional(),
  painted: z.boolean().optional(),
  serviceHistory: z.boolean().optional(),
  provinceSlug: z.string().min(1).optional(),
  askingPriceToman: z.number().int().min(0).optional(),
});

const matchSchema = z.object({
  budgetToman: z.number().int().min(0).max(100_000_000_000_000).optional(),
  bodyTypes: z.array(z.string()).max(20).optional(),
  fuels: z.array(z.string()).max(10).optional(),
  transmission: z.string().max(40).optional(),
  priorities: z.array(z.string()).max(10).optional(),
  provinceSlug: z.string().min(1).optional(),
});

const importSchema = z.object({
  basePriceUsd: z.number().min(0).max(100_000_000),
  exchangeRateToman: z.number().min(1).max(10_000_000),
  engineCc: z.number().min(0).max(20_000),
  fuel: z.string().min(1).max(40),
  isNew: z.boolean(),
  importType: z.string().min(1).max(40),
  originCountry: z.string().max(80).optional(),
  modelYear: z.number().int().min(1300).max(2100).optional(),
});

const tcoSchema = z.object({
  priceToman: z.number().min(0).max(100_000_000_000_000),
  modelId: z.number().int().positive().optional(),
  annualKm: z.number().min(1000).max(200_000).optional(),
  fuelPer100Km: z.number().min(0).max(100).optional(),
  fuelPriceToman: z.number().min(0).max(100_000_000).optional(),
  insuranceRate: z.number().min(0).max(1).optional(),
  maintenanceRate: z.number().min(0).max(1).optional(),
  taxRate: z.number().min(0).max(1).optional(),
  years: z.number().int().min(1).max(10).optional(),
});

router.get('/meta', async (c) => {
  const data = await getDecisionMeta();
  c.header('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
  return c.json({ success: true, data });
});

router.get('/market', zValidator('query', marketQuerySchema), async (c) => {
  const query = c.req.valid('query');
  const data = await getMarketOverview(query);
  c.header('Cache-Control', 'public, max-age=300, stale-while-revalidate=900');
  return c.json({ success: true, data });
});

router.post('/valuation', zValidator('json', valuationSchema), async (c) => {
  const body = c.req.valid('json');
  const data = await estimateValuation(body);
  return c.json({ success: true, data });
});

router.post('/match', zValidator('json', matchSchema), async (c) => {
  const body = c.req.valid('json');
  const data = await getMatches(body);
  c.header('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
  return c.json({ success: true, data });
});

router.post('/imports/quote', zValidator('json', importSchema), async (c) => {
  const body = c.req.valid('json');
  const data = await getCurrentImportQuote(body);
  c.header('Cache-Control', 'public, max-age=3600');
  return c.json({ success: true, data });
});

router.post('/tco', zValidator('json', tcoSchema), async (c) => {
  const body = c.req.valid('json');
  const data = await getCurrentTco(body);
  return c.json({ success: true, data });
});

export { router as decisionRouter };
