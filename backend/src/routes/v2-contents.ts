import { Hono } from 'hono';
import { contentController } from '../container.js';
import { auth, optionalAuth } from '../middleware/auth.js';
import { rateLimiter } from '../middleware/rateLimiter.js';

const router = new Hono();

// Public reads. `optionalAuth` lets the controller show drafts only to admins.
router.get('/', optionalAuth(), (c) => contentController.list(c));
router.get('/types', (c) => contentController.getContentTypes(c));
router.get('/categories', (c) => contentController.getCategories(c));
router.get('/bookmarks', auth(), (c) => contentController.getBookmarks(c));
router.get('/entity/:entityType/:entityId', (c) => contentController.getByEntity(c));
router.get('/category/:categoryId', (c) => contentController.getByCategory(c));
router.get('/:id{[0-9]+}/related', (c) => contentController.getRelated(c));
router.get('/:slug/toc', (c) => contentController.generateTOC(c));
router.get('/:slug', optionalAuth(), (c) => contentController.get(c));

// Writes are admin-only.
router.post('/', auth('admin'), (c) => contentController.create(c));
router.post('/:id/bookmark', auth(), (c) => contentController.bookmark(c));
router.post('/:id/relations', auth('admin'), (c) => contentController.addRelation(c));
router.post('/:id/links', auth('admin'), (c) => contentController.addLink(c));
router.post('/:id/tags', auth('admin'), (c) => contentController.addTags(c));
router.post('/:id/views', rateLimiter('article:view'), (c) => contentController.incrementViews(c));

router.patch('/:id', auth('admin'), (c) => contentController.update(c));

router.delete('/:id', auth('admin'), (c) => contentController.delete(c));
router.delete('/:id/bookmark', auth(), (c) => contentController.unbookmark(c));
router.delete('/:id/relations', auth('admin'), (c) => contentController.removeRelation(c));
router.delete('/:id/links', auth('admin'), (c) => contentController.removeLink(c));
router.delete('/:id/tags', auth('admin'), (c) => contentController.clearTags(c));

export { router as contentV2Router };
