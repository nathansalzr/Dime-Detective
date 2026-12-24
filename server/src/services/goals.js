import mongoose from 'mongoose';
import Goal from '../models/Goal.js';
import Transaction from '../models/Transaction.js';
import { HttpError } from '../middleware/errors.js';
import { dropIfOwnerGone } from './ownerCheck.js';
import { checkRoom } from './recordLimit.js';
import { toCents } from './transactions.js';

function toDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  return date.toJSON()?.slice(0, 10) === value ? date : null;
}

function cleanGoal(body = {}) {
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (!name || name.length > 50) throw new HttpError(400, 'name is required (max 50 characters)');
  const targetCents = toCents(body.targetAmount);
  if (targetCents === null) throw new HttpError(400, 'targetAmount must be a positive number with at most 2 decimals (e.g. 500.00)');
  const deadline = toDate(body.deadline);
  if (!deadline) throw new HttpError(400, 'deadline must be a valid date (YYYY-MM-DD)');
  return { name, targetCents, deadline };
}

// The user's transactions whose category matches a goal name, grouped by lowercase name.
// A Map, because on a plain object names like "constructor" already exist.
async function entriesByName(userId, goals) {
  if (goals.length === 0) return new Map();
  const rows = await Transaction.find({ userId, category: { $in: goals.map((g) => g.name) } })
    .collation({ locale: 'en', strength: 2 })
    .sort({ date: -1, createdAt: -1 });
  return Map.groupBy(rows, (row) => row.category.toLowerCase());
}

// Expenses put money into the goal; income with the same category takes it back out.
// The total never shows below $0, even if more was taken out than was ever added.
function withSaved(goal, entries = []) {
  const net = entries.reduce((sum, t) => sum + (t.type === 'expense' ? t.amountCents : -t.amountCents), 0);
  const savedCents = Math.max(0, net);
  return {
    ...goal.toJSON(),
    savedCents,
    remainingCents: Math.max(0, goal.targetCents - savedCents),
    reached: savedCents >= goal.targetCents,
    entries: entries.map((t) => t.toJSON()),
  };
}

export async function createGoal(userId, body) {
  const fields = cleanGoal(body);
  await checkRoom(Goal, userId);
  try {
    const goal = await Goal.create({ userId, ...fields });
    await dropIfOwnerGone(Goal, goal);
    const byName = await entriesByName(userId, [goal]);
    return withSaved(goal, byName.get(goal.name.toLowerCase()));
  } catch (err) {
    if (err.code === 11000) throw new HttpError(409, `You already have a ${fields.name} goal`);
    throw err;
  }
}

export async function listGoals(userId) {
  const goals = await Goal.find({ userId }).sort({ deadline: 1, createdAt: -1 });
  const byName = await entriesByName(userId, goals);
  return goals.map((goal) => withSaved(goal, byName.get(goal.name.toLowerCase())));
}

export async function deleteGoal(userId, id) {
  if (!mongoose.isValidObjectId(id)) throw new HttpError(404, 'Goal not found');
  const deleted = await Goal.findOneAndDelete({ _id: id, userId });
  if (!deleted) throw new HttpError(404, 'Goal not found');
}
