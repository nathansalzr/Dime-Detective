import { describe, it, expect, beforeAll, beforeEach, afterEach, afterAll } from 'vitest';
import request from 'supertest';
import Bill from '../src/models/Bill.js';
import Budget from '../src/models/Budget.js';
import Transaction from '../src/models/Transaction.js';
import { connectTestDB, clearTestDB, closeTestDB } from './setup-db.js';
import { testApp, signedInAgent } from './helpers.js';

// US-9: GET /api/insights runs every Case Files rule on the logged-in user's data.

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

// A month in which every rule has something to say.
async function seedTroubledMonth(userId = user.id) {
  await add('income', 'Paycheck', 100000, '2026-11-01', userId);
  await add('expense', 'Food', 10000, '2026-10-05', userId); // last month
  await add('expense', 'Food', 30000, '2026-11-05', userId); // +$200, +200%
  await add('expense', 'Rent', 90000, '2026-10-02', userId); // same rent both months: not a jump
  await add('expense', 'Rent', 90000, '2026-11-02', userId);
  await Budget.create({ userId, category: 'Food', limitCents: 20000, period: '2026-11' });
  await Bill.create({ userId, name: 'Phone', amountCents: 4500, dueDate: new Date('2020-01-01T00:00:00Z'), frequency: 'monthly', dueDay: 1 });
}

describe('GET /api/insights', () => {
  it('runs every rule and lists the clues, most serious first, each with a reason', async () => {
    await seedTroubledMonth();

    const res = await agent.get('/api/insights?month=2026-11');

    expect(res.status).toBe(200);
    expect(res.body.month).toBe('2026-11');
    expect(res.body.clues.map((c) => c.id)).toEqual(['over-budget', 'overdue-bills', 'spending-over-income', 'spending-jump']);
    expect(res.body.clues.map((c) => c.severity)).toEqual(['high', 'high', 'medium', 'medium']);
    for (const clue of res.body.clues) {
      expect(clue).toEqual({ id: expect.any(String), title: expect.any(String), severity: expect.any(String), reason: expect.any(String) });
    }
    expect(res.body.clues[0].reason).toBe('Food is $100.00 over its $200.00 limit.');
    expect(res.body.clues[3].reason).toBe('Food spending jumped from $100.00 last month to $300.00 (+200%).');
  });

  it('a new account has no clues (no errors)', async () => {
    const res = await agent.get('/api/insights?month=2026-11');

    expect(res.status).toBe(200);
    expect(res.body.clues).toEqual([]);
  });

  it('compares with the month before, even across a year boundary', async () => {
    await add('expense', 'Gifts', 2000, '2025-12-10');
    await add('expense', 'Gifts', 20000, '2026-01-10');

    const res = await agent.get('/api/insights?month=2026-01');

    expect(res.body.clues.find((c) => c.id === 'spending-jump').reason).toBe('Gifts spending jumped from $20.00 last month to $200.00 (+900%).');
  });

  it("never uses another user's data", async () => {
    const other = await signedInAgent(app);
    await seedTroubledMonth(other.user.id);

    const res = await agent.get('/api/insights?month=2026-11');

    expect(res.body.clues).toEqual([]);
  });

  it('a malformed month is a 400 { error }', async () => {
    for (const month of ['2026-13', 'abc', '']) {
      const res = await agent.get('/api/insights').query({ month });

      expect(res.status).toBe(400);
      expect(res.body.error).toMatch(/month/);
    }
  });

  it('no month means the current month', async () => {
    const res = await agent.get('/api/insights');

    expect(res.body.month).toBe(new Date().toISOString().slice(0, 7));
  });

  it('returns 401 when logged out', async () => {
    const res = await request(app).get('/api/insights');

    expect(res.status).toBe(401);
  });
});
