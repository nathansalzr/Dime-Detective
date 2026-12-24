import { describe, it, expect, beforeAll, beforeEach, afterEach, afterAll } from 'vitest';
import request from 'supertest';
import { connectTestDB, clearTestDB, closeTestDB } from './setup-db.js';
import { testApp, signedInAgent } from './helpers.js';

const app = testApp();
let agent;

beforeAll(connectTestDB);
beforeEach(async () => {
  ({ agent } = await signedInAgent(app));
});
afterEach(clearTestDB);
afterAll(closeTestDB);

const createGoal = (body = {}, as = agent) =>
  as.post('/api/goals').send({ name: 'Emergency fund', targetAmount: '1000', deadline: '2027-06-01', ...body });
const addTx = (body, as = agent) =>
  as.post('/api/transactions').send({ type: 'expense', category: 'Emergency fund', date: '2026-11-02', ...body });
const getGoal = async (as = agent, index = 0) => (await as.get('/api/goals')).body.goals[index];

describe('POST /api/goals', () => {
  // Every JavaScript object already has properties with these names.
  it.each(['constructor', '__proto__', 'toString'])('works for a goal named %s', async (name) => {
    expect((await createGoal({ name })).body.goal).toMatchObject({ name, savedCents: 0, entries: [] });
    await addTx({ category: name, amount: '25' });
    expect(await getGoal()).toMatchObject({ name, savedCents: 2500 });
  });

  it('creates a goal with nothing saved yet', async () => {
    const res = await createGoal();

    expect(res.status).toBe(201);
    expect(res.body.goal).toMatchObject({
      name: 'Emergency fund', targetCents: 100000, deadline: '2027-06-01', savedCents: 0, remainingCents: 100000, reached: false, entries: [],
    });
  });

  it.each([
    [{ name: '  ' }, 'name is required (max 50 characters)'],
    [{ targetAmount: '-5' }, 'targetAmount must be a positive number with at most 2 decimals (e.g. 500.00)'],
    [{ deadline: '2027-02-30' }, 'deadline must be a valid date (YYYY-MM-DD)'],
  ])('rejects %j', async (body, message) => {
    const res = await createGoal(body);
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: message });
  });

  it('rejects a second goal with the same name, ignoring capital letters', async () => {
    await createGoal();
    const res = await createGoal({ name: 'emergency FUND' });
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: 'You already have a emergency FUND goal' });
  });

  it('requires login', async () => {
    expect((await request(app).get('/api/goals')).status).toBe(401);
  });
});

describe('saved amount comes from transactions with the goal name as category', () => {
  it('counts expenses in that category, ignoring capital letters', async () => {
    await createGoal();
    await addTx({ amount: '250' });
    await addTx({ amount: '100.50', category: 'emergency FUND' });

    const goal = await getGoal();
    expect(goal).toMatchObject({ savedCents: 35050, remainingCents: 64950, reached: false });
    expect(goal.entries).toHaveLength(2);
  });

  it('ignores other categories', async () => {
    await createGoal();
    await addTx({ amount: '50', category: 'Food' });
    expect((await getGoal()).savedCents).toBe(0);
  });

  it('counts a transaction made before the goal existed', async () => {
    await addTx({ amount: '75' });
    const res = await createGoal();
    expect(res.body.goal.savedCents).toBe(7500);
  });

  it('takes money out when the transaction is income', async () => {
    await createGoal();
    await addTx({ amount: '300' });
    await addTx({ amount: '120', type: 'income' });
    expect((await getGoal()).savedCents).toBe(18000);
  });

  it('never goes below $0', async () => {
    await createGoal();
    await addTx({ amount: '10' });
    await addTx({ amount: '50', type: 'income' });
    expect((await getGoal()).savedCents).toBe(0);
  });

  it('undoing a contribution is deleting the transaction', async () => {
    await createGoal();
    const added = await addTx({ amount: '200' });
    await addTx({ amount: '25' });
    await agent.delete(`/api/transactions/${added.body.transaction.id}`);

    const goal = await getGoal();
    expect(goal.savedCents).toBe(2500);
    expect(goal.entries).toHaveLength(1);
  });

  it('editing the amount updates the goal', async () => {
    await createGoal();
    const added = await addTx({ amount: '200' });
    await agent.patch(`/api/transactions/${added.body.transaction.id}`).send({ amount: '60' });
    expect((await getGoal()).savedCents).toBe(6000);
  });

  it('marks the goal reached once the target is met', async () => {
    await createGoal({ targetAmount: '100' });
    await addTx({ amount: '100' });
    expect(await getGoal()).toMatchObject({ savedCents: 10000, remainingCents: 0, reached: true });
  });

  it('lists entries newest first', async () => {
    await createGoal();
    await addTx({ amount: '1', date: '2026-10-01' });
    await addTx({ amount: '2', date: '2026-11-01' });
    expect((await getGoal()).entries.map((e) => e.amountCents)).toEqual([200, 100]);
  });

  it("never counts another user's transactions or shows another user's goal", async () => {
    await createGoal();
    const { agent: other } = await signedInAgent(app);
    await addTx({ amount: '999' }, other);

    expect((await getGoal()).savedCents).toBe(0);
    expect((await other.get('/api/goals')).body.goals).toEqual([]);
  });
});

describe('DELETE /api/goals/:id', () => {
  it('removes the goal', async () => {
    const goal = (await createGoal()).body.goal;
    const res = await agent.delete(`/api/goals/${goal.id}`);

    expect(res.status).toBe(204);
    expect((await agent.get('/api/goals')).body.goals).toEqual([]);
  });

  it('leaves every transaction in the ledger untouched, category included', async () => {
    const goal = (await createGoal()).body.goal;
    await addTx({ amount: '200', note: 'First' });
    await addTx({ amount: '50', type: 'income', category: 'emergency FUND', note: 'Took some out' });
    const before = (await agent.get('/api/transactions')).body.transactions;

    await agent.delete(`/api/goals/${goal.id}`);

    const after = (await agent.get('/api/transactions')).body.transactions;
    expect(after).toEqual(before);
    expect(after.map((t) => t.category).sort()).toEqual(['Emergency fund', 'emergency FUND']);
  });

  it('re-creating a goal with the same name picks the old transactions back up', async () => {
    const goal = (await createGoal()).body.goal;
    await addTx({ amount: '200' });
    await agent.delete(`/api/goals/${goal.id}`);

    const again = await createGoal();
    expect(again.body.goal.savedCents).toBe(20000);
  });

  it('404s for a second delete, an unknown id, or a malformed id', async () => {
    const goal = (await createGoal()).body.goal;
    expect((await agent.delete(`/api/goals/${goal.id}`)).status).toBe(204);
    const again = await agent.delete(`/api/goals/${goal.id}`);
    expect(again.status).toBe(404);
    expect(again.body).toEqual({ error: 'Goal not found' });
    expect((await agent.delete('/api/goals/not-an-id')).status).toBe(404);
  });

  it("can't delete another user's goal", async () => {
    const goal = (await createGoal()).body.goal;
    const { agent: other } = await signedInAgent(app);

    expect((await other.delete(`/api/goals/${goal.id}`)).status).toBe(404);
    expect(await getGoal()).toMatchObject({ id: goal.id });
  });

  it('requires login', async () => {
    const goal = (await createGoal()).body.goal;
    expect((await request(app).delete(`/api/goals/${goal.id}`)).status).toBe(401);
  });
});
