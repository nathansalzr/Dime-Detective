import { Router } from 'express';
import * as controller from '../controllers/transactions.js';
import { requireAuth } from '../middleware/requireAuth.js';

const router = Router();

// Applies to every route below, so a new route can't be added unprotected by mistake.
router.use(requireAuth);

router.get('/', controller.list);
router.get('/categories', controller.categories);
router.post('/', controller.create);
router.patch('/:id', controller.update);
router.delete('/:id', controller.remove);

export default router;
