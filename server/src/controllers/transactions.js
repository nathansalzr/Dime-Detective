import * as service from '../services/transactions.js';
import { listCategories } from '../services/categories.js';

export async function categories(req, res) {
  res.json({ categories: await listCategories(req.session.userId) });
}

// requireAuth runs first, so req.session.userId is always the logged-in user.
export async function create(req, res) {
  const { transaction, created } = await service.createTransaction(req.session.userId, req.body);
  // 201 for a new transaction, 200 when a repeated requestId returns the saved one
  res.status(created ? 201 : 200).json({ transaction });
}

export async function list(req, res) {
  const transactions = await service.listTransactions(req.session.userId);
  res.json({ transactions });
}

export async function update(req, res) {
  const transaction = await service.updateTransaction(req.session.userId, req.params.id, req.body);
  res.json({ transaction });
}

export async function remove(req, res) {
  await service.deleteTransaction(req.session.userId, req.params.id);
  res.status(204).end();
}
