import { Router } from 'express';
import * as controller from '../controllers/transactions.js';

const router = Router();

router.post('/', controller.create);

export default router;
