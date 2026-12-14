import { Hono } from 'hono';
import { z } from 'zod';
import { zValidator } from '@hono/zod-validator';
import { categoryRepo } from '../repositories/category.js';
import { attributeRepo } from '../repositories/attribute.js';
import { auth } from '../middleware/auth.js';
import { AppError } from '../errors.js';

const router = new Hono();

// Public: get category tree
router.get('/', async (c) => {
  const categories = await categoryRepo.findAll();
  const tree = buildTree(categories);
  return c.json({ success: true, data: tree });
});

// Public: get attributes for a category
router.get('/:slug/attributes', async (c) => {
  const slug = c.req.param('slug');
  const category = await categoryRepo.findBySlug(slug);
  if (!category) throw AppError.notFound('Category not found');

  const attributes = await attributeRepo.findByCategory(category.id);
  return c.json({ success: true, data: attributes });
});

const createCategorySchema = z.object({
  name: z.string().min(1).max(120),
  name_en: z.string().max(120).optional(),
  slug: z.string().min(1).max(120).regex(/^[a-z0-9-]+$/),
  icon: z.string().max(100).optional(),
  parent_id: z.number().int().positive().nullable().optional(),
  sort_order: z.number().int().min(0).optional(),
});

router.post('/', auth('admin'), zValidator('json', createCategorySchema), async (c) => {
  const body = c.req.valid('json');
  const existing = await categoryRepo.findBySlug(body.slug);
  if (existing) throw AppError.resourceConflict('Category slug already exists');
  const category = await categoryRepo.create(body);
  return c.json({ success: true, data: category }, 201);
});

const createAttributeSchema = z.object({
  name: z.string().min(1).max(100),
  label: z.string().min(1).max(200),
  type: z.enum(['text', 'number', 'select', 'multi_select', 'boolean', 'range', 'color']),
  options: z.unknown().optional(),
  unit: z.string().max(50).optional(),
  is_required: z.boolean().optional(),
  is_filterable: z.boolean().optional(),
  sort_order: z.number().int().min(0).optional(),
});

router.post('/:id/attributes', auth('admin'), zValidator('json', createAttributeSchema), async (c) => {
  const categoryId = parseInt(c.req.param('id'), 10);
  if (!categoryId) throw AppError.validation('Invalid category id');
  const category = await categoryRepo.findById(categoryId);
  if (!category) throw AppError.notFound('Category not found');
  const body = c.req.valid('json');
  const attribute = await attributeRepo.create({ ...body, category_id: categoryId });
  return c.json({ success: true, data: attribute }, 201);
});

function buildTree(categories: { id: number; parent_id: number | null }[], parentId: number | null = null): unknown[] {
  return categories
    .filter((c) => c.parent_id === parentId)
    .map((c) => ({
      ...c,
      children: buildTree(categories, c.id),
    }));
}

export { router as categoryRouter };
