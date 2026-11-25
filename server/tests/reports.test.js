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

  it('returns 401 when logged out', async () => {
    const res = await request(app).get('/api/reports/summary?month=2026-11');

    expect(res.status).toBe(401);
    expect(res.body.error).toBeTruthy();
  });
});
