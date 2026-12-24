import { Router } from 'express';
import * as controller from '../controllers/auth.js';
import { requireAuth } from '../middleware/requireAuth.js';

const router = Router();

router.post('/signup/start', controller.startSignup);
router.post('/signup/finish', controller.finishSignup);
router.post('/verify', controller.verifyEmail);
router.post('/password/forgot', controller.forgotPassword);
router.post('/password/reset', controller.resetPassword);
router.post('/login', controller.login);
router.post('/logout', controller.logout);
router.get('/me', requireAuth, controller.me);
router.patch('/me', requireAuth, controller.updateMe);
router.delete('/me', requireAuth, controller.deleteMe);
router.post('/me/password', requireAuth, controller.changePassword);

export default router;
