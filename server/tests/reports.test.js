import { describe, it, expect, beforeAll, beforeEach, afterEach, afterAll } from 'vitest';
import request from 'supertest';
import Goal from '../src/models/Goal.js';
import Transaction from '../src/models/Transaction.js';
import { connectTestDB, clearTestDB, closeTestDB } from './setup-db.js';
import { testApp, signedInAgent } from './helpers.js';

// TE-01 (US-8 T36): GET /api/reports/summary. One test per input category
// (equivalence partition): normal month, empty month, month edges, invalid month,
// another user's data, and goal money (D-1). Each test is Arrange, Act, Assert.

const app = testApp();
let agent;
let user;

beforeAll(connectTestDB);
beforeEach(async () => {
  ({ agent, user } = await signedInAgent(app));
});
afterEach(clearTestDB);
afterAll(closeTestDB);

const add = (type, category, amountCents, date, userId = user.id) =>
  Transaction.create({ userId, type, category, amountCents, date: new Date(`${date}T00:00:00Z`) });

describe('GET /api/reports/summary', () => {
  it('TE-01a normal month: totals and spending by category match the transactions', async () => {
    // Arrange
    await add('income', 'Paycheck', 100000, '2026-11-01');
    await add('expense', 'Food', 1250, '2026-11-03');
    await add('expense', 'Gas', 4000, '2026-11-10');

    // Act
    const res = await agent.get('/api/reports/summary?month=2026-11');

    // Assert
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      month: '2026-11',
      incomeCents: 100000,
      expenseCents: 5250,
      savedToGoalsCents: 0,
      netCents: 94750,
      byCategory: [
        { category: 'Gas', expenseCents: 4000 },
        { category: 'Food', expenseCents: 1250 },
      ],
    });
  });

  it('TE-01a groups categories ignoring capital letters, like budgets do', async () => {
    await add('expense', 'Food', 1000, '2026-11-02');
    await add('expense', 'food', 500, '2026-11-04');

    const res = await agent.get('/api/reports/summary?month=2026-11');

    expect(res.body.byCategory).toEqual([{ category: 'Food', expenseCents: 1500 }]);
  });

  it('TE-01b empty month: every total is 0 and there are no categories', async () => {
    await add('expense', 'Food', 1250, '2026-11-03'); // a different month

    const res = await agent.get('/api/reports/summary?month=2026-10');

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ incomeCents: 0, expenseCents: 0, savedToGoalsCents: 0, netCents: 0, byCategory: [] });
  });

  it('TE-01c month edges: only the first through the last day of the month count (UTC)', async () => {
    await add('expense', 'Food', 1, '2026-10-31');
    await add('expense', 'Food', 10, '2026-11-01');
    await add('expense', 'Food', 100, '2026-11-30');
    await add('expense', 'Food', 1000, '2026-12-01');

    const res = await agent.get('/api/reports/summary?month=2026-11');

    expect(res.body.expenseCents).toBe(110);
  });

  it('TE-01c handles February in a leap year', async () => {
    await add('expense', 'Food', 10, '2028-02-29');
    await add('expense', 'Food', 100, '2028-03-01');

    const res = await agent.get('/api/reports/summary?month=2028-02');

    expect(res.body.expenseCents).toBe(10);
  });

  it('TE-01d invalid month values return 400 { error } and nothing crashes', async () => {
    for (const month of ['2026-13', '2026-00', '2026-1', 'abc', '']) {
      const res = await agent.get('/api/reports/summary').query({ month });

      expect(res.status, `month=${month}`).toBe(400);
      expect(res.body.error).toMatch(/month/);
    }

    const repeated = await agent.get('/api/reports/summary?month=2026-11&month=2026-12');
    expect(repeated.status).toBe(400);
  });

  it('TE-01d no month means the current month (same as budgets)', async () => {
    const res = await agent.get('/api/reports/summary');

    expect(res.status).toBe(200);
    expect(res.body.month).toBe(new Date().toISOString().slice(0, 7));
  });

  it("TE-01e another user's transactions are never included", async () => {
    const other = await signedInAgent(app);
    await add('expense', 'Food', 50000, '2026-11-05', other.user.id);
    await add('expense', 'Food', 1250, '2026-11-05');

    const res = await agent.get('/api/reports/summary?month=2026-11');

    expect(res.body.expenseCents).toBe(1250);
    expect(res.body.byCategory).toEqual([{ category: 'Food', expenseCents: 1250 }]);
  });

  it('D-1 goal money is counted as saved, not as spending or income', async () => {
    await Goal.create({ userId: user.id, name: 'Emergency fund', targetCents: 100000, deadline: new Date('2027-06-01') });
    await add('income', 'Paycheck', 100000, '2026-11-01');
    await add('expense', 'Food', 2000, '2026-11-02');
    await add('expense', 'emergency fund', 30000, '2026-11-03'); // put into the goal
    await add('income', 'Emergency fund', 5000, '2026-11-20'); // taken back out

    const res = await agent.get('/api/reports/summary?month=2026-11');

    expect(res.body).toMatchObject({
      incomeCents: 100000,
      expenseCents: 2000,
      savedToGoalsCents: 25000,
      // net is still all money in minus all money out: 105000 - 32000
      netCents: 73000,
      byCategory: [{ category: 'Food', expenseCents: 2000 }],
    });
  });

  it('D-1 goal names with non-English capitals match the same way the Goals page does', async () => {
    await Goal.create({ userId: user.id, name: 'Über trip', targetCents: 50000, deadline: new Date('2027-01-01') });
    await add('expense', 'Über trip', 30000, '2026-11-03');
    await add('expense', 'ÜBER TRIP', 1000, '2026-11-04');

    const res = await agent.get('/api/reports/summary?month=2026-11');

    expect(res.body).toMatchObject({ expenseCents: 0, savedToGoalsCents: 31000, byCategory: [] });
  });

  it('groups categories ignoring non-English capitals and shows the most-used spelling', async () => {
    await add('expense', 'Café', 100, '2026-11-01');
    await add('expense', 'Café', 100, '2026-11-02');
    await add('expense', 'CAFÉ', 100, '2026-11-03');

    const res = await agent.get('/api/reports/summary?month=2026-11');

    expect(res.body.byCategory).toEqual([{ category: 'Café', expenseCents: 300 }]);
  });

  it("D-1 another user's goal never turns this user's spending into savings", async () => {
    const other = await signedInAgent(app);
    await Goal.create({ userId: other.user.id, name: 'Food', targetCents: 50000, deadline: new Date('2027-01-01') });
    await add('expense', 'Food', 1250, '2026-11-02');

    const res = await agent.get('/api/reports/summary?month=2026-11');

    expect(res.body).toMatchObject({ expenseCents: 1250, savedToGoalsCents: 0 });
  });

  it('D-1 uses the goals that exist now: after a goal is deleted, its past money counts as spending', async () => {
    // Pinned on purpose (documented in docs/API.md, Reports): goals have no history,
    // so the report can only use today's goal list. Net is the same either way.
    const goal = await Goal.create({ userId: user.id, name: 'Trip', targetCents: 50000, deadline: new Date('2027-01-01') });
    await add('expense', 'Trip', 30000, '2026-10-03');
    const before = await agent.get('/api/reports/summary?month=2026-10');

    await Goal.deleteOne({ _id: goal._id });
    const after = await agent.get('/api/reports/summary?month=2026-10');

    expect(before.body).toMatchObject({ expenseCents: 0, savedToGoalsCents: 30000, netCents: -30000 });
    expect(after.body).toMatchObject({ expenseCents: 30000, savedToGoalsCents: 0, netCents: -30000 });
  });

  it('returns 401 when logged out', async () => {
    const res = await request(app).get('/api/reports/summary?month=2026-11');

    expect(res.status).toBe(401);
    expect(res.body.error).toBeTruthy();
  });
});

// T35: GET /api/reports/trend (US-8 AC3).
describe('GET /api/reports/trend', () => {
  it('returns 6 months, oldest first, with empty months filled with 0', async () => {
    // Arrange
    await add('income', 'Paycheck', 300000, '2026-07-01');
    await add('expense', 'Rent', 120000, '2026-07-02');
    await add('expense', 'Food', 5000, '2026-11-15');

    // Act
    const res = await agent.get('/api/reports/trend?months=6&end=2026-11');

    // Assert
    expect(res.status).toBe(200);
    expect(res.body.months.map((m) => m.month)).toEqual(['2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11']);
    expect(res.body.months[0]).toEqual({ month: '2026-06', incomeCents: 0, expenseCents: 0, savedToGoalsCents: 0, netCents: 0 });
    expect(res.body.months[1]).toMatchObject({ incomeCents: 300000, expenseCents: 120000, netCents: 180000 });
    expect(res.body.months[5]).toMatchObject({ incomeCents: 0, expenseCents: 5000, netCents: -5000 });
  });

  it('crosses a year boundary and ignores data outside the window', async () => {
    await add('expense', 'Food', 1, '2025-09-30'); // just before the window
    await add('expense', 'Food', 10, '2025-10-01');
    await add('expense', 'Food', 100, '2026-03-31');
    await add('expense', 'Food', 1000, '2026-04-01'); // just after the window

    const res = await agent.get('/api/reports/trend?months=6&end=2026-03');

    expect(res.body.months.map((m) => m.month)).toEqual(['2025-10', '2025-11', '2025-12', '2026-01', '2026-02', '2026-03']);
    expect(res.body.months.reduce((sum, m) => sum + m.expenseCents, 0)).toBe(110);
  });

  it('each month matches that month in the summary, including goal money', async () => {
    await Goal.create({ userId: user.id, name: 'Trip', targetCents: 50000, deadline: new Date('2027-01-01') });
    await add('income', 'Paycheck', 100000, '2026-11-01');
    await add('expense', 'Food', 2000, '2026-11-02');
    await add('expense', 'trip', 30000, '2026-11-03');

    const [trend, summary] = await Promise.all([
      agent.get('/api/reports/trend?months=1&end=2026-11'),
      agent.get('/api/reports/summary?month=2026-11'),
    ]);

    const { byCategory, ...totals } = summary.body;
    expect(byCategory).toHaveLength(1);
    expect(trend.body.months).toEqual([totals]);
  });

  it('defaults to the last 6 months ending this month', async () => {
    const res = await agent.get('/api/reports/trend');

    expect(res.status).toBe(200);
    expect(res.body.months).toHaveLength(6);
    expect(res.body.months[5].month).toBe(new Date().toISOString().slice(0, 7));
  });

  it("never includes another user's transactions", async () => {
    const other = await signedInAgent(app);
    await add('expense', 'Food', 50000, '2026-11-05', other.user.id);

    const res = await agent.get('/api/reports/trend?months=6&end=2026-11');

    expect(res.body.months.every((m) => m.expenseCents === 0)).toBe(true);
  });

  it('rejects bad months or end values with 400 { error }', async () => {
    for (const query of [{ months: '0' }, { months: '13' }, { months: 'abc' }, { months: '2.5' }, { end: '2026-13' }, { end: 'abc' }]) {
      const res = await agent.get('/api/reports/trend').query(query);

      expect(res.status, JSON.stringify(query)).toBe(400);
      expect(res.body.error).toMatch(/months|end/);
    }
  });

  it('returns 401 when logged out', async () => {
    const res = await request(app).get('/api/reports/trend');

    expect(res.status).toBe(401);
  });
});
