import { Router } from 'express';
import * as controller from '../controllers/insights.js';
import { requireAuth } from '../middleware/requireAuth.js';

const router = Router();
router.use(requireAuth);
router.get('/', controller.list);
router.get('/findings', controller.findings);
router.post('/feedback', controller.saveFeedback);
router.delete('/feedback', controller.clearFeedback);
router.delete('/feedback/:findingId', controller.removeFeedback);

export default router;
