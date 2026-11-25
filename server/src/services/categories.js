import mongoose from 'mongoose';
import Budget from '../models/Budget.js';
import Goal from '../models/Goal.js';
import Transaction from '../models/Transaction.js';

// Offered to every account so a new user picks a common name instead of typing one.
export const STARTER_CATEGORIES = ['Bills', 'Entertainment', 'Food', 'Gas', 'Health', 'Paycheck', 'Rent', 'Shopping', 'Utilities'];

// Each distinct category in a collection, as { _id: 'food', label: 'Food' }.
// Grouped ignoring capital letters, the same rule budgets and reports use.
const distinct = (Model, userId) =>
  Model.aggregate([
    { $match: { userId: new mongoose.Types.ObjectId(userId) } },
    // $min keeps one spelling, and the same one on every request
    { $group: { _id: { $toLower: '$category' }, label: { $min: '$category' } } },
  ]);

// The choices for the category menu: the user's own categories (from transactions
// and budgets) plus the starter list, once each, A to Z. The user's spelling wins
// over a starter's ("food" stays "food"). Savings goal names are left out: their
// transactions are goal money, picked on the Goals page, not a spending category.
export async function listCategories(userId) {
  const [fromTransactions, fromBudgets, goals] = await Promise.all([
    distinct(Transaction, userId),
    distinct(Budget, userId),
    Goal.find({ userId }, { name: 1 }),
  ]);

  const byKey = new Map();
  for (const { _id, label } of [...fromTransactions, ...fromBudgets]) if (!byKey.has(_id)) byKey.set(_id, label);
  for (const label of STARTER_CATEGORIES) if (!byKey.has(label.toLowerCase())) byKey.set(label.toLowerCase(), label);
  for (const goal of goals) byKey.delete(goal.name.toLowerCase());

  return [...byKey.values()].sort((a, b) => a.localeCompare(b));
}
