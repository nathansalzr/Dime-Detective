import mongoose from 'mongoose';
import Goal from '../models/Goal.js';
import Transaction from '../models/Transaction.js';
import { HttpError } from '../middleware/errors.js';

const currentMonth = () => new Date().toISOString().slice(0, 7);

function cleanMonth(value) {
  if (value === undefined) return currentMonth();
  if (typeof value !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) {
    throw new HttpError(400, 'month must be YYYY-MM');
  }
  return value;
}

// [first day of the month, first day of the next month), in UTC like every stored date.
function monthRange(month) {
  const start = new Date(`${month}-01T00:00:00Z`);
  const end = new Date(start);
  end.setUTCMonth(end.getUTCMonth() + 1);
  return { start, end };
}

// Income, spending and net for one month, plus spending by category.
// Money moved into or out of a savings goal (a transaction whose category is a goal's
// name, the way US-6 records contributions) is reported as savedToGoalsCents instead of
// as income or spending, so saving doesn't look like spending (D-1).
// netCents is every dollar in minus every dollar out, so it always matches the ledger.
export async function getSummary(userId, query) {
  const month = cleanMonth(query?.month);
  const { start, end } = monthRange(month);

  const [rows, goals] = await Promise.all([
    Transaction.aggregate([
      { $match: { userId: new mongoose.Types.ObjectId(userId), date: { $gte: start, $lt: end } } },
      {
        $group: {
          _id: { category: { $toLower: '$category' }, type: '$type' },
          // Show one spelling per category; $min keeps it the same on every request.
          label: { $min: '$category' },
          cents: { $sum: '$amountCents' },
        },
      },
    ]),
    Goal.find({ userId }, { name: 1 }),
  ]);

  const goalNames = new Set(goals.map((goal) => goal.name.toLowerCase()));
  let incomeCents = 0;
  let expenseCents = 0;
  let savedToGoalsCents = 0;
  const byCategory = [];

  for (const { _id, label, cents } of rows) {
    if (goalNames.has(_id.category)) {
      savedToGoalsCents += _id.type === 'expense' ? cents : -cents;
    } else if (_id.type === 'income') {
      incomeCents += cents;
    } else {
      expenseCents += cents;
      byCategory.push({ category: label, expenseCents: cents });
    }
  }

  byCategory.sort((a, b) => b.expenseCents - a.expenseCents || a.category.localeCompare(b.category));

  return {
    month,
    incomeCents,
    expenseCents,
    savedToGoalsCents,
    netCents: incomeCents - expenseCents - savedToGoalsCents,
    byCategory,
  };
}
