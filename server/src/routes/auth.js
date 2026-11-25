import { Router } from 'express';
import * as controller from '../controllers/auth.js';
import { requireAuth } from '../middleware/requireAuth.js';

const router = Router();

router.post('/signup', controller.signup);
router.post('/login', controller.login);
router.post('/logout', controller.logout);
router.get('/me', requireAuth, controller.me);
router.patch('/me', requireAuth, controller.updateMe);
router.post('/me/password', requireAuth, controller.changePassword);

export default router;
