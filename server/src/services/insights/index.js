import { listBills } from '../bills.js';
import { listBudgets } from '../budgets.js';
import { cleanMonth, getSummary, shiftMonth, toMonth } from '../reports.js';
import overBudget from './rules/overBudget.js';
import overdueBills from './rules/overdueBills.js';
import spendingJump from './rules/spendingJump.js';
import spendingOverIncome from './rules/spendingOverIncome.js';

// US-9 "Case Files": clues about a user's month. Each rule is
// { id, title, severity, check(data) -> { reason } | null } in its own file under rules/,
// so adding a rule means adding one file and one line below.
export const RULES = [overBudget, overdueBills, spendingOverIncome, spendingJump];

const SEVERITY_ORDER = { high: 0, medium: 1, low: 2 };

// Everything the rules look at, loaded once and in parallel. It reuses the dashboard's
// summary (US-8), budgets (US-5) and bills (US-7), so a clue always agrees with the
// numbers on those pages. Every source is scoped to the logged-in user.
async function gatherData(userId, month) {
  const previousMonth = toMonth(shiftMonth(month, -1));
  const [summary, previous, { budgets }, { overdue }] = await Promise.all([
    getSummary(userId, { month }),
    getSummary(userId, { month: previousMonth }),
    listBudgets(userId, { period: month }),
    listBills(userId),
  ]);
  return { month, summary, previous, budgets, overdueBills: overdue };
}

// Runs every rule; rules that find nothing return null and are left out. Most serious
// first; rules with the same severity keep the order of RULES.
export async function getInsights(userId, query) {
  const month = cleanMonth(query?.month, 'month');
  const data = await gatherData(userId, month);

  const clues = [];
  for (const rule of RULES) {
    const found = rule.check(data);
    if (found) clues.push({ id: rule.id, title: rule.title, severity: rule.severity, reason: found.reason });
  }
  clues.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);

  return { month, clues };
}
