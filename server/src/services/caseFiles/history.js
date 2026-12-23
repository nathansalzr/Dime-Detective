import Bill from '../../models/Bill.js';
import Goal from '../../models/Goal.js';
import Transaction from '../../models/Transaction.js';
import { shiftMonth, toMonth } from '../reports.js';
import { dayOfMonth, daysBetween, lastDayOf, monthOf, toDay } from './dates.js';
import { median, near } from './stats.js';

// Loads and cleans what the detectors look at. Only loadHistory touches the database;
// buildHistory is pure, so tests can hand it plain objects and a fixed day.

export const WINDOW_MONTHS = 12; // before the requested month
export const MAX_TRANSACTIONS = 5000;
export const MONTHS_NEEDED = 3; // fewer full months than this is still "learning"
const BASELINE_MONTHS = 6;
const TRACKED_MIN = 3; // transactions that make a month count as tracked
const FIRST_MONTH_LATEST_DAY = 3;
const REFUND_DAYS = 60;
const FEW_CHARGES = 3;
const BILLS_CATEGORY = 'bills'; // where "Mark paid" on the Bills page records payments

// Categories and goal names fold exactly like reports.js, so totals match the dashboard.
export const foldCategory = (text) => text.toLowerCase();
// Notes and bill names are typed by hand, so extra spaces are ignored too.
export const foldText = (text) => text.trim().replace(/\s+/g, ' ').toLowerCase();

const byAge = (a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

export async function loadHistory(userId, month, today) {
  const window = { $gte: shiftMonth(month, -WINDOW_MONTHS), $lt: shiftMonth(month, 1) };
  const [transactions, goals, bills] = await Promise.all([
    // one more than the limit, so buildHistory can tell that some were left out
    Transaction.find({ userId, date: window })
      .sort({ date: -1, createdAt: -1 })
      .limit(MAX_TRANSACTIONS + 1)
      .lean(),
    Goal.find({ userId }, { name: 1 }).lean(),
    Bill.find({ userId }).lean(),
  ]);
  return buildHistory({ month, today, transactions, goals, bills });
}

function cleanTransaction(row) {
  const date = toDay(row.date);
  const note = row.note ?? '';
  return {
    id: String(row._id ?? row.id),
    type: row.type,
    category: row.category,
    key: foldCategory(row.category),
    note,
    noteKey: foldText(note),
    amountCents: row.amountCents,
    date,
    month: monthOf(date),
    day: dayOfMonth(date),
    createdAt: row.createdAt ? new Date(row.createdAt).getTime() : 0,
  };
}

function cleanBill(row) {
  const dueDate = toDay(row.dueDate);
  return {
    id: String(row._id ?? row.id),
    name: row.name,
    nameKey: foldText(row.name),
    amountCents: row.amountCents,
    dueDate,
    dueDay: row.dueDay ?? dayOfMonth(dueDate), // bills saved before dueDay existed
    frequency: row.frequency,
    lastPaidDate: row.lastPaidDate ? toDay(row.lastPaidDate) : null,
  };
}

// Marks each expense that was fully paid back: an income in the same category for exactly
// the same amount, up to 60 days later. Each refund cancels the latest expense before it.
function markRefunds(expenses, incomes) {
  const open = new Map(); // category and amount -> unmatched expenses, oldest first
  for (const expense of expenses) {
    const key = JSON.stringify([expense.key, expense.amountCents]);
    if (!open.has(key)) open.set(key, []);
    open.get(key).push(expense);
  }
  for (const refund of incomes) {
    const candidates = open.get(JSON.stringify([refund.key, refund.amountCents])) ?? [];
    const match = candidates.findLast((e) => !e.refunded && e.date <= refund.date);
    if (match && daysBetween(match.date, refund.date) <= REFUND_DAYS) match.refunded = true;
  }
}

// The most-used spelling; a tie goes to the lowest code point, as in reports.js.
function commonSpelling(rows) {
  const uses = new Map();
  for (const { category } of rows) uses.set(category, (uses.get(category) ?? 0) + 1);
  let best = null;
  for (const [label, count] of uses) {
    if (!best || count > best.count || (count === best.count && label < best.label)) best = { label, count };
  }
  return best?.label;
}

const sum = (rows) => rows.reduce((total, row) => total + row.amountCents, 0);

function groupBy(rows, keyOf) {
  const groups = new Map();
  for (const row of rows) {
    const key = keyOf(row);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  return groups;
}

// The latest tracked months before `month`, oldest first. A month with too few
// transactions is a gap, not a month of zero spending.
function baselineMonths(rows, { month, today, earliest }) {
  return [...groupBy(rows, (row) => row.month)]
    .filter(([m, list]) => {
      if (m >= month || m >= monthOf(today)) return false; // an unfinished month isn't a fair comparison
      if (earliest && m === earliest.month && earliest.day > FIRST_MONTH_LATEST_DAY) return false;
      return list.length >= TRACKED_MIN;
    })
    .map(([m]) => m)
    .sort()
    .slice(-BASELINE_MONTHS);
}

export function buildHistory({ month, today, transactions, goals = [], bills: billRows = [] }) {
  const firstMonth = toMonth(shiftMonth(month, -WINDOW_MONTHS));
  let loaded = transactions
    .map(cleanTransaction)
    .filter((t) => t.month >= firstMonth && t.month <= month)
    .sort(byAge);
  const state = { empty: loaded.length === 0, droppedMonth: null };
  if (loaded.length > MAX_TRANSACTIONS) {
    loaded = loaded.slice(-MAX_TRANSACTIONS);
    state.droppedMonth = loaded[0].month; // may be incomplete
  }
  // People often start mid-month. After a drop, the next month is known to be complete.
  const earliest = state.droppedMonth ? null : loaded[0];
  if (state.droppedMonth) loaded = loaded.filter((t) => t.month !== state.droppedMonth);

  // Goal money is saving, not spending, whichever way it moves (D-1).
  const goalNames = new Set(goals.map((goal) => foldCategory(goal.name)));
  const rows = loaded.filter((t) => !goalNames.has(t.key));
  const expenses = rows.filter((t) => t.type === 'expense');
  markRefunds(
    expenses,
    rows.filter((t) => t.type === 'income'),
  );

  const baseline = baselineMonths(rows, { month, today, earliest });
  const n = baseline.length;

  const byCategory = groupBy(expenses, (e) => e.key);
  const categories = new Map();
  for (const [key, list] of byCategory) {
    const byMonth = groupBy(list, (e) => e.month);
    const inMonth = byMonth.get(month) ?? [];
    categories.set(key, {
      key,
      label: commonSpelling(inMonth.length > 0 ? inMonth : list),
      expenses: list,
      inMonth,
      totals: baseline.map((m) => sum(byMonth.get(m) ?? [])), // a tracked month without it is a real 0
      fewCharges: median(baseline.map((m) => byMonth.get(m)?.length ?? 0)) <= FEW_CHARGES,
    });
  }

  // A payment of a bill has the bill's name as its note. The category alone is weaker, so
  // it also needs a similar amount: a bill called "Gas" must not swallow the user's fuel.
  const bills = billRows.map(cleanBill);
  for (const expense of expenses) {
    const categoryName = foldText(expense.category);
    const { fewCharges } = categories.get(expense.key);
    expense.billIds = bills
      .filter(
        (bill) =>
          expense.noteKey === bill.nameKey ||
          (categoryName === bill.nameKey && fewCharges && near(expense.amountCents, bill.amountCents)),
      )
      .map((bill) => bill.id);
    expense.isBill = expense.billIds.length > 0 || expense.key === BILLS_CATEGORY;
  }
  const billNames = new Set(bills.map((bill) => bill.nameKey));
  for (const category of categories.values()) {
    // payment dates move between months, so these can't be compared month by month
    category.isBills = category.key === BILLS_CATEGORY || (category.fewCharges && billNames.has(foldText(category.key)));
  }

  const lastDay = lastDayOf(month);
  return {
    month,
    today,
    lastDay,
    asOf: today < lastDay ? today : lastDay,
    state: state.empty ? 'none' : n < MONTHS_NEEDED ? 'learning' : 'ready',
    droppedMonth: state.droppedMonth,
    baseline, // YYYY-MM, oldest first
    n,
    expenses, // oldest first, without goal money
    categories, // folded name -> the category's label, charges and baseline totals
    monthTotals: baseline.map((m) => sum(expenses.filter((e) => e.month === m))),
    bills,
  };
}

// Same-day copies of a charge count once where single charges are compared. The copy
// recorded first stands for all of them, so its id doesn't change when another is added.
export function withoutCopies(expenses) {
  return [...groupBy(expenses, (e) => copyKey(e)).values()].map((copies) => ({ ...copies[0], copies: copies.length }));
}

export const copyKey = (e) => JSON.stringify([e.key, e.noteKey, e.amountCents, e.date]);

export { commonSpelling, groupBy, sum };
