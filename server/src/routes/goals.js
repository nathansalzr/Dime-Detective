import { Router } from 'express';
import * as controller from '../controllers/goals.js';
import { requireAuth } from '../middleware/requireAuth.js';

const router = Router();
router.use(requireAuth);
router.get('/', controller.list);
router.post('/', controller.create);
router.post('/:id/contribute', controller.contribute);

export default router;