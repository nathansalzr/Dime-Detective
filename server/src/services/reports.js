import mongoose from 'mongoose';
import Goal from '../models/Goal.js';
import Transaction from '../models/Transaction.js';
import { HttpError } from '../middleware/errors.js';

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const currentMonth = () => new Date().toISOString().slice(0, 7);

export function cleanMonth(value, field) {
  if (value === undefined) return currentMonth();
  if (typeof value !== 'string' || !MONTH.test(value)) throw new HttpError(400, `${field} must be YYYY-MM`);
  return value;
}

function cleanMonthCount(value) {
  if (value === undefined) return 6;
  if (typeof value !== 'string' || !/^\d+$/.test(value) || Number(value) < 1 || Number(value) > 12) {
    throw new HttpError(400, 'months must be a whole number from 1 to 12');
  }
  return Number(value);
}

// Moves a YYYY-MM month by a number of months, as a UTC date on the 1st.
export function shiftMonth(month, by) {
  const date = new Date(`${month}-01T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + by);
  return date;
}

export const toMonth = (date) => date.toISOString().slice(0, 7);

// One way to ignore capital letters everywhere in this file. JavaScript's toLowerCase
// handles every alphabet ("Über" -> "über"); MongoDB's $toLower only handles A to Z,
// so the database groups by the exact spelling and the folding happens here.
const fold = (name) => name.toLowerCase();

// Adds up the user's transactions from `start` up to (not including) `end`. The database
// does the adding per month, exact category spelling and type; then spellings that differ
// only in capital letters are merged into one row, labeled with the most-used spelling.
async function totals(userId, start, end) {
  const [exact, goals] = await Promise.all([
    Transaction.aggregate([
      { $match: { userId: new mongoose.Types.ObjectId(userId), date: { $gte: start, $lt: end } } },
      {
        $group: {
          _id: {
            month: { $dateToString: { date: '$date', format: '%Y-%m', timezone: 'UTC' } },
            category: '$category',
            type: '$type',
          },
          cents: { $sum: '$amountCents' },
          uses: { $sum: 1 },
        },
      },
    ]),
    Goal.find({ userId }, { name: 1 }),
  ]);

  const merged = new Map();
  for (const { _id, cents, uses } of exact) {
    const key = fold(_id.category);
    const id = `${_id.month}|${key}|${_id.type}`;
    const row = merged.get(id) ?? { month: _id.month, key, type: _id.type, cents: 0, label: _id.category, labelUses: 0 };
    row.cents += cents;
    // most uses wins; a tie goes to the lowest code point ("Food" before "food"), so the
    // label is the same on every request
    if (uses > row.labelUses || (uses === row.labelUses && _id.category < row.label)) {
      row.label = _id.category;
      row.labelUses = uses;
    }
    merged.set(id, row);
  }

  return { rows: [...merged.values()], goalNames: new Set(goals.map((goal) => fold(goal.name))) };
}

const emptyMonth = (month) => ({ month, incomeCents: 0, expenseCents: 0, savedToGoalsCents: 0, netCents: 0 });

// Sorts one aggregated row into a month's totals. Money moved into or out of a savings
// goal (a transaction whose category is a goal's name, the way US-6 records it) is
// savedToGoalsCents, not income or spending (D-1). Returns true for a spending row.
function addRow(month, { key, type, cents }, goalNames) {
  if (goalNames.has(key)) {
    month.savedToGoalsCents += type === 'expense' ? cents : -cents;
    return false;
  }
  if (type === 'income') {
    month.incomeCents += cents;
    return false;
  }
  month.expenseCents += cents;
  return true;
}

// netCents is every dollar in minus every dollar out, so it always matches the ledger.
const withNet = (m) => ({ ...m, netCents: m.incomeCents - m.expenseCents - m.savedToGoalsCents });

// One month: totals plus spending by category, largest first.
export async function getSummary(userId, query) {
  const month = cleanMonth(query?.month, 'month');
  const { rows, goalNames } = await totals(userId, shiftMonth(month, 0), shiftMonth(month, 1));

  const result = emptyMonth(month);
  const byCategory = [];
  for (const row of rows) {
    if (addRow(result, row, goalNames)) byCategory.push({ category: row.label, expenseCents: row.cents });
  }
  byCategory.sort((a, b) => b.expenseCents - a.expenseCents || a.category.localeCompare(b.category));

  return { ...withNet(result), byCategory };
}

// The last `months` months ending with `end` (both included), oldest first.
// Months with no transactions are still listed, with every total at 0.
export async function getTrend(userId, query) {
  const end = cleanMonth(query?.end, 'end');
  const count = cleanMonthCount(query?.months);
  const { rows, goalNames } = await totals(userId, shiftMonth(end, 1 - count), shiftMonth(end, 1));

  const months = Array.from({ length: count }, (_, i) => emptyMonth(toMonth(shiftMonth(end, i + 1 - count))));
  const byMonth = new Map(months.map((m) => [m.month, m]));
  for (const row of rows) addRow(byMonth.get(row.month), row, goalNames);

  return { months: months.map(withNet) };
}
