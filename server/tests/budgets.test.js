import { describe, it, expect, beforeAll, beforeEach, afterEach, afterAll } from 'vitest';
import request from 'supertest';
import Budget from '../src/models/Budget.js';
import Transaction from '../src/models/Transaction.js';
import { connectTestDB, clearTestDB, closeTestDB } from './setup-db.js';
import { testApp, signedInAgent } from './helpers.js';

const app = testApp();
let agent;
let user;

beforeAll(async () => {
  await connectTestDB();
  await Budget.init(); // build the unique index before the tests rely on it
});
beforeEach(async () => {
  ({ agent, user } = await signedInAgent(app));
});
afterEach(clearTestDB);
afterAll(closeTestDB);

const spend = (category, amountCents, date, userId = user.id, type = 'expense') =>
  Transaction.create({ userId, category, amountCents, type, date: new Date(date) });

describe('POST /api/budgets', () => {
  // Every JavaScript object already has properties with these names.
  it.each(['constructor', '__proto__'])('works for a budget named %s', async (category) => {
    const res = await agent.post('/api/budgets').send({ category, limit: '100', period: '2026-11' });
    expect(res.body.budget).toMatchObject({ category, spentCents: 0, remainingCents: 10000, overLimit: false });
    await spend(category, 2500, '2026-11-02');
    const list = await agent.get('/api/budgets?period=2026-11');
    expect(list.body.budgets[0]).toMatchObject({ category, spentCents: 2500, remainingCents: 7500 });
  });

  it('creates a budget with the limit stored in cents', async () => {
    const res = await agent.post('/api/budgets').send({ category: ' Food ', limit: '250.50', period: '2026-11' });

    expect(res.status).toBe(201);
    expect(res.body.budget).toMatchObject({ category: 'Food', limitCents: 25050, period: '2026-11', spentCents: 0, overLimit: false });
  });

  it('rejects bad input with a 400 naming the field', async () => {
    const bad = [
      [{ limit: '10' }, /category/],
      [{ category: 'Food', limit: '0' }, /limit/],
      [{ category: 'Food', limit: '1.234' }, /limit/],
      [{ category: 'Food', limit: 'abc' }, /limit/],
      [{ category: 'Food', limit: '10', period: '2026-13' }, /period/],
      [{ category: 'x'.repeat(51), limit: '10' }, /category/],
    ];
    for (const [body, message] of bad) {
      const res = await agent.post('/api/budgets').send(body);
      expect(res.status).toBe(400);
      expect(res.body.error).toMatch(message);
    }
  });

  it('returns 409 for a second budget in the same category and month, ignoring case', async () => {
    await agent.post('/api/budgets').send({ category: 'Food', limit: '100', period: '2026-11' });
    const res = await agent.post('/api/budgets').send({ category: 'food', limit: '200', period: '2026-11' });

    expect(res.status).toBe(409);
    expect(await Budget.countDocuments()).toBe(1);
  });

  it('allows the same category in another month and for another user', async () => {
    await agent.post('/api/budgets').send({ category: 'Food', limit: '100', period: '2026-11' });
    const nextMonth = await agent.post('/api/budgets').send({ category: 'Food', limit: '100', period: '2026-12' });
    const other = await signedInAgent(app);
    const otherUser = await other.agent.post('/api/budgets').send({ category: 'Food', limit: '100', period: '2026-11' });

    expect(nextMonth.status).toBe(201);
    expect(otherUser.status).toBe(201);
  });

  it('ignores a userId sent in the body', async () => {
    const other = await signedInAgent(app);
    await agent.post('/api/budgets').send({ category: 'Food', limit: '100', period: '2026-11', userId: other.user.id });

    expect(await Budget.countDocuments({ userId: user.id })).toBe(1);
    expect(await Budget.countDocuments({ userId: other.user.id })).toBe(0);
  });
});

describe('GET /api/budgets', () => {
  it("computes spent from that month's expenses only, ignoring case, income and other months", async () => {
    await agent.post('/api/budgets').send({ category: 'Food', limit: '100', period: '2026-11' });
    await spend('Food', 3000, '2026-11-01');
    await spend('food', 2500, '2026-11-30');
    await spend('Food', 9999, '2026-10-31'); // last month
    await spend('Food', 9999, '2026-12-01'); // next month
    await spend('Food', 9999, '2026-11-15', user.id, 'income');
    await spend('Rent', 9999, '2026-11-15'); // other category

    const res = await agent.get('/api/budgets?period=2026-11');

    expect(res.body.period).toBe('2026-11');
    expect(res.body.budgets).toHaveLength(1);
    expect(res.body.budgets[0]).toMatchObject({ limitCents: 10000, spentCents: 5500, remainingCents: 4500, overLimit: false });
  });

  it('flags a budget as over its limit only when spending exceeds it', async () => {
    await agent.post('/api/budgets').send({ category: 'Food', limit: '50', period: '2026-11' });
    await spend('Food', 5000, '2026-11-05');
    expect((await agent.get('/api/budgets?period=2026-11')).body.budgets[0].overLimit).toBe(false);

    await spend('Food', 1, '2026-11-06');
    const [budget] = (await agent.get('/api/budgets?period=2026-11')).body.budgets;
    expect(budget).toMatchObject({ spentCents: 5001, remainingCents: -1, overLimit: true });
  });

  it("only shows the logged-in user's budgets and spending", async () => {
    const other = await signedInAgent(app);
    await agent.post('/api/budgets').send({ category: 'Food', limit: '100', period: '2026-11' });
    await other.agent.post('/api/budgets').send({ category: 'Food', limit: '100', period: '2026-11' });
    await spend('Food', 700, '2026-11-02', other.user.id);

    const mine = (await agent.get('/api/budgets?period=2026-11')).body.budgets;
    expect(mine).toHaveLength(1);
    expect(mine[0].spentCents).toBe(0);
  });

  it('defaults to the current month and rejects a malformed period', async () => {
    const res = await agent.get('/api/budgets');
    expect(res.body.period).toBe(new Date().toISOString().slice(0, 7));

    expect((await agent.get('/api/budgets?period=nov')).status).toBe(400);
  });
});

describe('PATCH and DELETE /api/budgets/:id', () => {
  const makeBudget = async (as = agent) => (await as.post('/api/budgets').send({ category: 'Food', limit: '100', period: '2026-11' })).body.budget;

  it('changes the limit', async () => {
    const { id } = await makeBudget();
    const res = await agent.patch(`/api/budgets/${id}`).send({ limit: '75.25' });

    expect(res.status).toBe(200);
    expect(res.body.budget.limitCents).toBe(7525);
    expect((await agent.patch(`/api/budgets/${id}`).send({ limit: '-5' })).status).toBe(400);
  });

  it('deletes a budget, and a second delete is a 404', async () => {
    const { id } = await makeBudget();

    expect((await agent.delete(`/api/budgets/${id}`)).status).toBe(204);
    expect((await agent.delete(`/api/budgets/${id}`)).status).toBe(404);
  });

  it("returns 404 for another user's budget and a malformed id, and leaves the budget alone", async () => {
    const other = await signedInAgent(app);
    const { id } = await makeBudget(other.agent);

    expect((await agent.patch(`/api/budgets/${id}`).send({ limit: '1' })).status).toBe(404);
    expect((await agent.delete(`/api/budgets/${id}`)).status).toBe(404);
    expect((await agent.delete('/api/budgets/not-an-id')).status).toBe(404);
    expect((await Budget.findById(id)).limitCents).toBe(10000);
  });
});

describe('auth', () => {
  it('returns 401 when logged out', async () => {
    for (const res of [await request(app).get('/api/budgets'), await request(app).post('/api/budgets').send({})]) {
      expect(res.status).toBe(401);
    }
  });
});
