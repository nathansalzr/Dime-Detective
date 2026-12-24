import mongoose from 'mongoose';
import Budget from '../models/Budget.js';
import Transaction from '../models/Transaction.js';
import { HttpError } from '../middleware/errors.js';
import { dropIfOwnerGone } from './ownerCheck.js';
import { checkRoom } from './recordLimit.js';
import { toCents } from './transactions.js';

const notFound = () => new HttpError(404, 'Budget not found');

const currentPeriod = () => new Date().toISOString().slice(0, 7);

function cleanPeriod(value) {
  if (value === undefined) return currentPeriod();
  if (typeof value !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) {
    throw new HttpError(400, 'period must be a month (YYYY-MM)');
  }
  return value;
}

function cleanCategory(value) {
  const clean = typeof value === 'string' ? value.trim() : '';
  if (clean.length === 0 || clean.length > 50) throw new HttpError(400, 'category is required (max 50 characters)');
  return clean;
}

function cleanLimit(value) {
  const cents = toCents(value);
  if (cents === null) throw new HttpError(400, 'limit must be a positive number with at most 2 decimals (e.g. 250.00)');
  return cents;
}

// Total expenses per category (case-insensitive) in a YYYY-MM month, as a Map: food => 4200.
// Not a plain object, because names like "constructor" already exist on one.
async function spentByCategory(userId, period) {
  const start = new Date(`${period}-01T00:00:00Z`);
  const end = new Date(start);
  end.setUTCMonth(end.getUTCMonth() + 1);
  const rows = await Transaction.aggregate([
    { $match: { userId: new mongoose.Types.ObjectId(userId), type: 'expense', date: { $gte: start, $lt: end } } },
    { $group: { _id: { $toLower: '$category' }, spentCents: { $sum: '$amountCents' } } },
  ]);
  return new Map(rows.map((row) => [row._id, row.spentCents]));
}

const withSpent = (budget, spent) => {
  const spentCents = spent.get(budget.category.toLowerCase()) ?? 0;
  return { ...budget.toJSON(), spentCents, remainingCents: budget.limitCents - spentCents, overLimit: spentCents > budget.limitCents };
};

export async function listBudgets(userId, query) {
  const period = cleanPeriod(query?.period);
  const [budgets, spent] = await Promise.all([
    Budget.find({ userId, period }).sort({ category: 1 }).collation({ locale: 'en', strength: 2 }),
    spentByCategory(userId, period),
  ]);
  return { period, budgets: budgets.map((budget) => withSpent(budget, spent)) };
}

export async function createBudget(userId, body) {
  const input = body ?? {};
  const fields = { category: cleanCategory(input.category), limitCents: cleanLimit(input.limit), period: cleanPeriod(input.period) };
  await checkRoom(Budget, userId);
  try {
    const budget = await Budget.create({ userId, ...fields });
    await dropIfOwnerGone(Budget, budget);
    return withSpent(budget, await spentByCategory(userId, fields.period));
  } catch (err) {
    if (err.code === 11000) throw new HttpError(409, `You already have a ${fields.category} budget for ${fields.period}`);
    throw err;
  }
}

// Only the limit can change; a different category or month is a different budget.
// Both lookups match the id AND the logged-in user, so another user's budget is a 404.
export async function updateBudget(userId, id, body) {
  const limitCents = cleanLimit(body?.limit);
  if (!mongoose.isValidObjectId(id)) throw notFound();
  const budget = await Budget.findOneAndUpdate({ _id: id, userId }, { $set: { limitCents } }, { returnDocument: 'after', runValidators: true });
  if (!budget) throw notFound();
  return withSpent(budget, await spentByCategory(userId, budget.period));
}

export async function deleteBudget(userId, id) {
  if (!mongoose.isValidObjectId(id)) throw notFound();
  const deleted = await Budget.findOneAndDelete({ _id: id, userId });
  if (!deleted) throw notFound();
}
