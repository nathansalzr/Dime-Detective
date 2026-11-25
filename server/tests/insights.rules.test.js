import { describe, it, expect } from 'vitest';
import overBudget from '../src/services/insights/rules/overBudget.js';
import overdueBills from '../src/services/insights/rules/overdueBills.js';
import spendingOverIncome from '../src/services/insights/rules/spendingOverIncome.js';
import spendingJump, { JUMP_MIN_CENTS } from '../src/services/insights/rules/spendingJump.js';

// US-9: one unit test group per Case Files rule. Rules are pure functions over data
// that's already loaded, so these tests need no database.

const month = (over = {}) => ({ incomeCents: 0, expenseCents: 0, savedToGoalsCents: 0, netCents: 0, byCategory: [], ...over });

// The shape every rule receives (see services/insights/index.js).
const data = (over = {}) => ({ month: '2026-11', summary: month(), previous: month(), budgets: [], overdueBills: [], ...over });

const budget = (category, spentCents, limitCents) => ({ category, spentCents, limitCents, overLimit: spentCents > limitCents });

describe('rule shape', () => {
  it.each([overBudget, overdueBills, spendingOverIncome, spendingJump])('$id has an id, a title, a severity and a check', (rule) => {
    expect(rule.id).toMatch(/^[a-z-]+$/);
    expect(rule.title).toBeTruthy();
    expect(['high', 'medium', 'low']).toContain(rule.severity);
    expect(typeof rule.check).toBe('function');
  });
});

describe('over-budget', () => {
  it('flags every budget over its limit and says by how much', () => {
    const clue = overBudget.check(data({ budgets: [budget('Food', 11250, 10000), budget('Rent', 50000, 50000), budget('Gas', 9000, 5000)] }));

    expect(clue.reason).toBe('Food is $12.50 over its $100.00 limit. Gas is $40.00 over its $50.00 limit.');
  });

  it('no clue when every budget is at or under its limit (exactly at the limit is not over)', () => {
    expect(overBudget.check(data({ budgets: [budget('Rent', 50000, 50000), budget('Food', 100, 10000)] }))).toBeNull();
  });

  it('no clue with no budgets', () => {
    expect(overBudget.check(data())).toBeNull();
  });
});

describe('overdue-bills', () => {
  it('names each overdue bill with its amount and due date', () => {
    const clue = overdueBills.check(
      data({ overdueBills: [{ name: 'Rent', amountCents: 120000, dueDate: '2026-11-01' }, { name: 'Phone', amountCents: 4500, dueDate: '2026-11-05' }] }),
    );

    expect(clue.reason).toBe('2 bills are past due: Rent ($1,200.00, due Nov 1, 2026), Phone ($45.00, due Nov 5, 2026).');
  });

  it('uses "is" for one bill', () => {
    const clue = overdueBills.check(data({ overdueBills: [{ name: 'Rent', amountCents: 120000, dueDate: '2026-11-01' }] }));

    expect(clue.reason).toBe('Rent ($1,200.00, due Nov 1, 2026) is past due.');
  });

  it('no clue when nothing is overdue', () => {
    expect(overdueBills.check(data())).toBeNull();
  });
});

describe('spending-over-income', () => {
  it('flags spending more than income, with both amounts', () => {
    const clue = spendingOverIncome.check(data({ summary: month({ incomeCents: 100000, expenseCents: 125000 }) }));

    expect(clue.reason).toBe('You spent $250.00 more than you earned in November 2026 ($1,250.00 spent, $1,000.00 earned).');
  });

  it('flags spending with no income at all', () => {
    const clue = spendingOverIncome.check(data({ summary: month({ expenseCents: 5000 }) }));

    expect(clue.reason).toContain('$50.00 more than you earned');
  });

  it('no clue when spending equals or is under income', () => {
    expect(spendingOverIncome.check(data({ summary: month({ incomeCents: 5000, expenseCents: 5000 }) }))).toBeNull();
    expect(spendingOverIncome.check(data({ summary: month({ incomeCents: 9000, expenseCents: 5000 }) }))).toBeNull();
  });

  it('money saved to goals is not counted as spending', () => {
    expect(spendingOverIncome.check(data({ summary: month({ incomeCents: 5000, expenseCents: 4000, savedToGoalsCents: 3000 }) }))).toBeNull();
  });

  it('no clue for an empty month', () => {
    expect(spendingOverIncome.check(data())).toBeNull();
  });
});

describe('spending-jump', () => {
  const withCategories = (now, before) =>
    data({
      summary: month({ byCategory: now.map(([category, expenseCents]) => ({ category, expenseCents })) }),
      previous: month({ byCategory: before.map(([category, expenseCents]) => ({ category, expenseCents })) }),
    });

  it('flags the category with the biggest increase vs. last month', () => {
    const clue = spendingJump.check(withCategories([['Food', 25000], ['Gas', 12000]], [['Food', 10000], ['Gas', 5000]]));

    expect(clue.reason).toBe('Food spending jumped from $100.00 last month to $250.00 (+150%).');
  });

  it('matches categories ignoring capital letters', () => {
    const clue = spendingJump.check(withCategories([['food', 25000]], [['Food', 10000]]));

    expect(clue.reason).toContain('from $100.00 last month to $250.00');
  });

  it('flags a new category with nothing last month', () => {
    const clue = spendingJump.check(withCategories([['Concerts', 15000]], []));

    expect(clue.reason).toBe('You spent $150.00 on Concerts this month and nothing last month.');
  });

  it(`ignores small jumps: under $${JUMP_MIN_CENTS / 100} more, or under 50% more`, () => {
    expect(spendingJump.check(withCategories([['Food', 10000 + JUMP_MIN_CENTS - 1]], [['Food', 10000]]))).toBeNull(); // +$49.99
    expect(spendingJump.check(withCategories([['Rent', 140000]], [['Rent', 100000]]))).toBeNull(); // +$400 but only +40%
  });

  it('exactly $50 and exactly 50% more is flagged (the boundary is included)', () => {
    expect(spendingJump.check(withCategories([['Food', 15000]], [['Food', 10000]]))).not.toBeNull();
  });

  it('spending that went down is not a jump', () => {
    expect(spendingJump.check(withCategories([['Food', 1000]], [['Food', 90000]]))).toBeNull();
  });

  it('no clue for two empty months', () => {
    expect(spendingJump.check(data())).toBeNull();
  });
});
