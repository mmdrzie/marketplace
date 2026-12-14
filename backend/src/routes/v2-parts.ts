import { Hono } from 'hono';
import { partsController } from '../domain/presentation/parts/PartsController.js';

const router = new Hono();

// Parts categories
router.get('/categories', (c) => partsController.getCategories(c));
router.get('/categories/:slug', (c) => partsController.getCategory(c));

// Parts
router.get('/', (c) => partsController.listParts(c));
router.get('/search/vehicle', (c) => partsController.searchByVehicle(c));

// Stores must be registered before the numeric /:id route. Hono matches
// parameter routes eagerly, so "/:id" would otherwise swallow "/stores"
// (parseInt('stores') -> NaN -> Postgres bigint 22P02).
router.get('/stores', (c) => partsController.listStores(c));
router.get('/stores/:slug', (c) => partsController.getStore(c));

router.get('/:id{[0-9]+}', (c) => partsController.getPart(c));
router.get('/:id{[0-9]+}/stores', (c) => partsController.getPartStores(c));

export { router as partsV2Router };
