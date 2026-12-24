import { nextDueDate } from '../src/services/recurrence.js';

// Made-up data for the demo (server/scripts/demo.js). Nothing here belongs to a real person.
// demoData(today) returns three accounts. Every date is a YYYY-MM-DD string, and no
// transaction is dated after `today`, so the demo looks right on any day it is started.

const PASSWORD = 'demo-only-password'; // only ever used against the in-memory demo database
const HISTORY_MONTHS = 8;

const iso = (date) => date.toISOString().slice(0, 10);
const utc = (day) => new Date(`${day}T00:00:00Z`);

function addDays(day, count) {
  const date = utc(day);
  date.setUTCDate(date.getUTCDate() + count);
  return iso(date);
}

// The month `back` months before the month of `today`, as YYYY-MM.
function monthBack(today, back) {
  const date = utc(`${today.slice(0, 7)}-01`);
  date.setUTCMonth(date.getUTCMonth() - back);
  return iso(date).slice(0, 7);
}

const expense = (date, category, note, amountCents) => ({ type: 'expense', date, category, note, amountCents });
const income = (date, category, note, amountCents) => ({ type: 'income', date, category, note, amountCents });

// Ordinary spending: [day, category, note, cents]. The amounts are moved a little each month
// (see `vary`), so none of these looks like a fixed subscription.
const ORDINARY = [
  [1, 'Groceries', 'Corner Market', 8240],
  [2, 'Transport', 'Fuel', 3410],
  [3, 'Eating Out', 'Noodle bar', 2350],
  [5, 'Shopping', 'Socks', 2875],
  [6, 'Eating Out', 'Coffee and bagel', 1240],
  [8, 'Groceries', 'Green Basket', 7815],
  [9, 'Entertainment', 'Bowling', 2450],
  [10, 'Transport', 'Bus card', 2500],
  [11, 'Eating Out', 'Taco truck', 1890],
  [13, 'Shopping', 'Notebook and pens', 3320],
  [15, 'Groceries', 'Corner Market', 9130],
  [17, 'Transport', 'Fuel', 3655],
  [18, 'Eating Out', 'Pizza night', 3180],
  [20, 'Entertainment', 'Board game cafe', 2790],
  [22, 'Groceries', 'Green Basket', 8465],
  [24, 'Eating Out', 'Sandwich shop', 1475],
  [25, 'Shopping', 'Phone case', 4160],
  [27, 'Eating Out', 'Curry house', 2690],
];

// Whole-percent changes per month: small enough to be normal, too big for "the same amount".
const WOBBLE = [0, 6, -5, 4, -7, 8, -3, 5];
const vary = (cents, back, row) => Math.round((cents * (100 + WOBBLE[(back * 3 + row) % WOBBLE.length])) / 100);

const ordinaryMonth = (month, back) =>
  ORDINARY.map(([day, category, note, cents], row) =>
    expense(`${month}-${String(day).padStart(2, '0')}`, category, note, vary(cents, back, row)),
  );

// What makes this month different, one line per finding the demo should show.
const THIS_MONTH = [
  [1, 'Groceries', 'Corner Market', 8390],
  [2, 'Transport', 'Fuel', 3520],
  // category-high: Eating Out is well above its usual month, with no single huge charge
  [2, 'Eating Out', 'Noodle bar', 5230],
  [3, 'Eating Out', 'Pizza night', 5845],
  [4, 'Eating Out', 'Curry house', 6120],
  [6, 'Eating Out', 'Taco truck', 4980],
  [7, 'Eating Out', 'Brunch with friends', 6410],
  [5, 'Shopping', 'Desk lamp', 3890],
  // unusual-charge: far above every earlier Shopping charge
  [6, 'Shopping', 'Headphones', 38900],
  // possible-duplicate: the same charge twice on one day
  [4, 'Entertainment', 'Movie tickets', 3150],
  [4, 'Entertainment', 'Movie tickets', 3150],
  [8, 'Groceries', 'Green Basket', 7760],
];

// A monthly bill due `offset` days from today, plus its earlier payments through the app
// (category "Bills", note = the bill's name, like services/bills.js writes them).
function monthlyBill(name, amountCents, today, offset, start) {
  const dueDate = addDays(today, offset);
  const dueDay = Number(dueDate.slice(8));
  const payments = [];
  for (let back = HISTORY_MONTHS + 1; back >= 1; back -= 1) {
    // from the 1st, one step forward lands on the bill's own day (or the month's last day)
    const paid = iso(nextDueDate(utc(`${monthBack(dueDate, back + 1)}-01`), 'monthly', dueDay));
    if (paid >= start && paid <= today) payments.push(expense(paid, 'Bills', name, amountCents));
  }
  return {
    bill: { name, amountCents, dueDate, dueDay, frequency: 'monthly', lastPaidDate: payments.at(-1)?.date },
    payments,
  };
}

function fullAccount(today) {
  const thisMonth = today.slice(0, 7);
  const start = `${monthBack(today, HISTORY_MONTHS)}-01`;
  const transactions = [];

  for (let back = HISTORY_MONTHS; back >= 1; back -= 1) {
    const month = monthBack(today, back);
    transactions.push(
      income(`${month}-01`, 'Paycheck', 'Campus job', 185000),
      income(`${month}-15`, 'Paycheck', 'Campus job', 185000),
      expense(`${month}-02`, 'Emergency Fund', 'Monthly saving', 15000), // goal transfer, not spending
      expense(`${month}-01`, 'Subscriptions', 'StreamBox', 1599),
      expense(`${month}-01`, 'Health', 'City Gym', 3500),
      ...ordinaryMonth(month, back),
    );
  }

  // Bought and returned two months ago: a refund, so it must not count as unusual.
  const returned = monthBack(today, 2);
  transactions.push(expense(`${returned}-12`, 'Shopping', 'Jacket', 12999), income(`${returned}-19`, 'Shopping', 'Jacket returned', 12999));

  // This month. Days that haven't come yet are moved back to today.
  const soFar = (day) => {
    const date = `${thisMonth}-${String(day).padStart(2, '0')}`;
    return date > today ? today : date;
  };
  transactions.push(
    income(soFar(1), 'Paycheck', 'Campus job', 185000),
    expense(soFar(2), 'Emergency Fund', 'Monthly saving', 15000),
    expense(soFar(1), 'Subscriptions', 'StreamBox', 1899), // recurring-price-up: was $15.99
    expense(soFar(1), 'Health', 'City Gym', 3500), // recurring-untracked: not on the Bills page
    ...THIS_MONTH.map(([day, category, note, cents]) => expense(soFar(day), category, note, cents)),
  );
  if (today >= `${thisMonth}-15`) transactions.push(income(`${thisMonth}-15`, 'Paycheck', 'Campus job', 185000));

  const bills = [
    monthlyBill('Electricity', 7200, today, 1, start), // bill-upcoming that can't be dismissed
    monthlyBill('Internet', 6000, today, 5, start), // bill-upcoming that can
    monthlyBill('Phone', 4500, today, -3, start), // overdue: left to the overdue-bills rule
  ];
  for (const { payments } of bills) transactions.push(...payments);

  // Rent was paid on the 1st, so it is next due on the 1st of next month.
  for (let back = HISTORY_MONTHS; back >= 0; back -= 1) {
    transactions.push(expense(`${monthBack(today, back)}-01`, 'Bills', 'Rent', 95000));
  }
  const rent = {
    name: 'Rent',
    amountCents: 95000,
    dueDate: `${monthBack(today, -1)}-01`,
    dueDay: 1,
    frequency: 'monthly',
    lastPaidDate: `${thisMonth}-01`,
  };

  return {
    transactions,
    bills: [...bills.map(({ bill }) => bill), rent],
    goals: [{ name: 'Emergency Fund', targetCents: 300000, deadline: `${Number(today.slice(0, 4)) + 1}-12-31` }],
    budgets: [
      { category: 'Eating Out', limitCents: 18000, period: thisMonth }, // over its limit
      { category: 'Groceries', limitCents: 40000, period: thisMonth },
    ],
  };
}

// One full month plus whatever fits in this one: "Still learning your habits".
function newAccount(today) {
  const last = monthBack(today, 1);
  const thisMonth = today.slice(0, 7);
  const soFar = ORDINARY.map(([day, ...rest]) => [`${thisMonth}-${String(day).padStart(2, '0')}`, ...rest]).filter(([date]) => date <= today);
  return {
    transactions: [
      income(`${last}-01`, 'Paycheck', 'Library job', 120000),
      ...ordinaryMonth(last, 1),
      income(`${thisMonth}-01`, 'Paycheck', 'Library job', 120000),
      ...soFar.map(([date, category, note, cents], row) => expense(date, category, note, vary(cents, 0, row))),
    ],
    bills: [],
    goals: [],
    budgets: [],
  };
}

const emptyAccount = () => ({ transactions: [], bills: [], goals: [], budgets: [] });

export function demoData(today) {
  return [
    { key: 'full', about: '8 months of history, every kind of finding', name: 'Demo Full', email: 'full@demo.test', password: PASSWORD, ...fullAccount(today) },
    { key: 'new', about: 'one full month only, still learning', name: 'Demo New', email: 'new@demo.test', password: PASSWORD, ...newAccount(today) },
    { key: 'empty', about: 'no data at all', name: 'Demo Empty', email: 'empty@demo.test', password: PASSWORD, ...emptyAccount() },
  ];
}
