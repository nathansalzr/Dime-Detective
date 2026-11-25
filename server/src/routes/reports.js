import { Router } from 'express';
import * as controller from '../controllers/reports.js';
import { requireAuth } from '../middleware/requireAuth.js';

const router = Router();
router.use(requireAuth);
router.get('/summary', controller.summary);
router.get('/trend', controller.trend);

export default router;
