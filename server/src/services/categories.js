import mongoose from 'mongoose';
import Budget from '../models/Budget.js';
import Goal from '../models/Goal.js';
import Transaction from '../models/Transaction.js';

// Offered to every account so a new user picks a common name instead of typing one.
// The client keeps the same list as its offline fallback (client/src/lib/starterCategories.js);
// a test checks the two match.
export const STARTER_CATEGORIES = ['Bills', 'Entertainment', 'Food', 'Gas', 'Health', 'Paycheck', 'Rent', 'Shopping', 'Utilities'];

// JavaScript's toLowerCase handles every alphabet ("CAFÉ" -> "café"); MongoDB's $toLower
// only handles A to Z. So the database counts exact spellings and all folding happens here.
const fold = (name) => name.toLowerCase();

// How many times each exact spelling is used, as [{ _id: 'Food', uses: 3 }].
const spellings = (Model, userId) =>
  Model.aggregate([
    { $match: { userId: new mongoose.Types.ObjectId(userId) } },
    { $group: { _id: '$category', uses: { $sum: 1 } } },
  ]);

// The choices for the category menu: the user's own categories (from transactions
// and budgets) plus the starter list, once each ignoring capital letters, A to Z.
// Each shows the spelling the user uses most (a tie goes to the lowest code point,
// so the menu is the same on every request). The user's spelling wins over a starter's.
// Savings goal names are left out: their transactions are goal money, added on the
// Goals page, not a spending category.
export async function listCategories(userId) {
  const [fromTransactions, fromBudgets, goals] = await Promise.all([
    spellings(Transaction, userId),
    spellings(Budget, userId),
    Goal.find({ userId }, { name: 1 }),
  ]);

  const uses = new Map(); // exact spelling -> uses across transactions and budgets
  for (const { _id, uses: n } of [...fromTransactions, ...fromBudgets]) uses.set(_id, (uses.get(_id) ?? 0) + n);

  const best = new Map(); // folded name -> { label, uses }
  for (const [label, n] of uses) {
    const key = fold(label);
    const current = best.get(key);
    if (!current || n > current.uses || (n === current.uses && label < current.label)) best.set(key, { label, uses: n });
  }
  for (const label of STARTER_CATEGORIES) if (!best.has(fold(label))) best.set(fold(label), { label, uses: 0 });
  for (const goal of goals) best.delete(fold(goal.name));

  return [...best.values()].map((c) => c.label).sort((a, b) => a.localeCompare(b));
}
