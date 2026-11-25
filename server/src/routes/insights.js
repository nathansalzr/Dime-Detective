import { Router } from 'express';
import * as controller from '../controllers/insights.js';
import { requireAuth } from '../middleware/requireAuth.js';

const router = Router();
router.use(requireAuth);
router.get('/', controller.list);

export default router;
