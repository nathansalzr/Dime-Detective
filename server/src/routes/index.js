import { Router } from 'express';
import authRouter from './auth.js';
import budgetsRouter from './budgets.js';
import budgetsRouter from './budgets.js';
import transactionsRouter from './transactions.js';

// Every API route is mounted under /api in app.js. Feature routers
// (auth, transactions, budgets, ...) get added here as they are built.
const router = Router();

router.get('/health', (req, res) => {
  res.json({ status: 'ok' });
});

router.use('/auth', authRouter);
router.use('/transactions', transactionsRouter);
router.use('/budgets', budgetsRouter);
router.use('/budgets', budgetsRouter);

export default router;
