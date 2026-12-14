import { Hono } from 'hono';
import { z } from 'zod';
import { zValidator } from '@hono/zod-validator';
import { attributeRepo } from '../repositories/attribute.js';
import { auth } from '../middleware/auth.js';
import { AppError } from '../errors.js';

const router = new Hono();

const updateAttributeSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  label: z.string().min(1).max(200).optional(),
  type: z.enum(['text', 'number', 'select', 'multi_select', 'boolean', 'range', 'color']).optional(),
  options: z.unknown().optional(),
  unit: z.string().max(50).optional(),
  is_required: z.boolean().optional(),
  is_filterable: z.boolean().optional(),
  sort_order: z.number().int().min(0).optional(),
}).strict();

router.put('/:id', auth('admin'), zValidator('json', updateAttributeSchema), async (c) => {
  const id = parseInt(c.req.param('id'), 10);
  if (!id) throw AppError.validation('Invalid attribute id');
  const updated = await attributeRepo.update(id, c.req.valid('json'));
  if (!updated) throw AppError.notFound('Attribute not found');
  return c.json({ success: true, data: updated });
});

router.delete('/:id', auth('admin'), async (c) => {
  const id = parseInt(c.req.param('id') || '', 10);
  if (!id) throw AppError.validation('Invalid attribute id');
  await attributeRepo.delete(id);
  return c.json({ success: true, data: null });
});

export { router as attributeAdminRouter };
