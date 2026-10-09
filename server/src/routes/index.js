import { Router } from 'express';
import transactionsRouter from './transactions.js';

// Every API route is mounted under /api in app.js. Feature routers
// (auth, transactions, budgets, ...) get added here as they are built.
const router = Router();

router.get('/health', (req, res) => {
  res.json({ status: 'ok' });
});

router.use('/transactions', transactionsRouter);

export default router;
