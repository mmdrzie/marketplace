import { Hono } from 'hono';
import { z } from 'zod';
import { zValidator } from '@hono/zod-validator';
import { optionalAuth } from '../middleware/auth.js';
import { rateLimiter } from '../middleware/rateLimiter.js';
import { insuranceService } from '../domain/services/insuranceService.js';

const router = new Hono();

const leadSchema = z.object({
  name: z.string().min(2).max(100),
  national_code: z.string().max(20).optional().default(''),
  phone: z.string().min(7).max(20),
  category: z.string().max(100).optional().default(''),
  insurer: z.string().max(100).optional().default(''),
  brand: z.string().max(100).optional().default(''),
  model: z.string().max(100).optional().default(''),
  year: z.string().max(20).optional().default(''),
  usage: z.string().max(100).optional().default(''),
  details: z.record(z.string(), z.unknown()).optional().default({}),
});

router.post('/leads', optionalAuth(), rateLimiter('global'), zValidator('json', leadSchema), async (c) => {
  const body = c.req.valid('json');
  const user = c.get('user') as { id?: string } | undefined;
  const created = await insuranceService.createLead({
    userId: user?.id ?? null,
    name: body.name,
    nationalCode: body.national_code,
    phone: body.phone,
    category: body.category,
    insurer: body.insurer,
    brand: body.brand,
    model: body.model,
    year: body.year,
    usage: body.usage,
    details: body.details,
  });
  return c.json({ success: true, data: created }, 201);
});

export { router as insuranceRouter };
