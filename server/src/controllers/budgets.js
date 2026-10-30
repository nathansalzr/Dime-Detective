import * as service from '../services/budgets.js';

// requireAuth runs first, so req.session.userId is always the logged-in user.
export async function list(req, res) {
  res.json(await service.listBudgets(req.session.userId, req.query));
}

export async function create(req, res) {
  const budget = await service.createBudget(req.session.userId, req.body);
  res.status(201).json({ budget });
}

export async function update(req, res) {
  const budget = await service.updateBudget(req.session.userId, req.params.id, req.body);
  res.json({ budget });
}

export async function remove(req, res) {
  await service.deleteBudget(req.session.userId, req.params.id);
  res.status(204).end();
}
