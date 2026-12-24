import { Router } from 'express';
import authRouter from './auth.js';
import billsRouter from './bills.js';
import budgetsRouter from './budgets.js';
import transactionsRouter from './transactions.js';
import goalsRouter from './goals.js';
import insightsRouter from './insights.js';
import reportsRouter from './reports.js';

// Every API route is mounted under /api in app.js. Feature routers
// (auth, transactions, budgets, ...) get added here as they are built.
const router = Router();

router.get('/health', (req, res) => {
  res.json({ status: 'ok' });
});

// Who the privacy page says to write to.
router.get('/contact', (req, res) => {
  res.json({ email: req.app.locals.contactEmail ?? null });
});

// What the sign-up and forgotten password pages need to show the bot check, if there is one.
router.get('/bot-check', (req, res) => {
  res.json({ siteKey: req.app.locals.botCheck?.siteKey ?? null });
});

router.use('/auth', authRouter);
router.use('/transactions', transactionsRouter);
router.use('/goals', goalsRouter);
router.use('/budgets', budgetsRouter);
router.use('/bills', billsRouter);
router.use('/reports', reportsRouter);
router.use('/insights', insightsRouter);

export default router;
