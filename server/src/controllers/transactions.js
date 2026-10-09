import { DEMO_USER_ID } from '../config/demoUser.js';
import * as service from '../services/transactions.js';

// TODO(US-3): use the logged-in user
export async function create(req, res) {
  const transaction = await service.createTransaction(DEMO_USER_ID, req.body);
  res.status(201).json({ transaction });
}

export async function list(req, res) {
  const transactions = await service.listTransactions(DEMO_USER_ID);
  res.json({ transactions });
}
