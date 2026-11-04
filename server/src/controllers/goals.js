import * as service from '../services/goals.js';

export async function create(req, res) {
  const goal = await service.createGoal(req.session.userId, req.body);
  res.status(201).json({ goal });
}

export async function list(req, res) {
  const goals = await service.listGoals(req.session.userId);
  res.json({ goals });
}

export async function remove(req, res) {
  await service.deleteGoal(req.session.userId, req.params.id);
  res.status(204).end();
}
