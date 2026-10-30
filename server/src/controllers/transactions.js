import * as service from '../services/transactions.js';

// requireAuth runs first, so req.session.userId is always the logged-in user.
export async function create(req, res) {
  const transaction = await service.createTransaction(req.session.userId, req.body);
  res.status(201).json({ transaction });
}

export async function list(req, res) {
  const transactions = await service.listTransactions(req.session.userId);
  res.json({ transactions });
}
