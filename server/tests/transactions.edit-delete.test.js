import { describe, it, expect, beforeAll, beforeEach, afterEach, afterAll } from 'vitest';
import request from 'supertest';
import Transaction from '../src/models/Transaction.js';
import { connectTestDB, clearTestDB, closeTestDB } from './setup-db.js';
import { testApp, signedInAgent } from './helpers.js';

const app = testApp();
let agent;
let tx;

beforeAll(connectTestDB);
beforeEach(async () => {
  ({ agent } = await signedInAgent(app));
  const res = await agent
    .post('/api/transactions')
    .send({ amount: '12.50', type: 'expense', category: 'Food', date: '2026-10-09', note: 'Lunch' });
  tx = res.body.transaction;
});
afterEach(clearTestDB);
afterAll(closeTestDB);

const patch = (body, id = tx.id, as = agent) => as.patch(`/api/transactions/${id}`).send(body);
const remove = (id = tx.id, as = agent) => as.delete(`/api/transactions/${id}`);

describe('PATCH /api/transactions/:id (US-4 AC1)', () => {
  it('changes every editable field and saves it', async () => {
    const res = await patch({ amount: '40', type: 'income', category: 'Refund', date: '2026-10-11', note: 'Returned shoes' });

    expect(res.status).toBe(200);
    expect(res.body.transaction).toMatchObject({
      id: tx.id,
      amountCents: 4000,
      type: 'income',
      category: 'Refund',
      date: '2026-10-11',
      note: 'Returned shoes',
    });
    const list = await agent.get('/api/transactions');
    expect(list.body.transactions[0]).toMatchObject({ amountCents: 4000, category: 'Refund' });
  });

  it('changes only the fields that are sent', async () => {
    const res = await patch({ amount: '15' });

    expect(res.body.transaction).toMatchObject({ amountCents: 1500, category: 'Food', note: 'Lunch', date: '2026-10-09' });
  });

  it.each([
    [{ amount: 'abc' }, 'amount must be a positive number with at most 2 decimals (e.g. 12.50)'],
    [{ amount: '-5' }, 'amount must be a positive number with at most 2 decimals (e.g. 12.50)'],
    [{ type: 'refund' }, "type must be 'income' or 'expense'"],
    [{ category: '  ' }, 'category is required (max 50 characters)'],
    [{ date: '2026-02-30' }, 'date must be a valid date (YYYY-MM-DD)'],
    [{ note: 'x'.repeat(201) }, 'note must be text (max 200 characters)'],
    [{}, 'send at least one field to change: amount, type, category, date, or note'],
  ])('rejects %j with the same message as add, and changes nothing', async (body, message) => {
    const res = await patch(body);

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: message });
    const saved = await Transaction.findById(tx.id);
    expect(saved.amountCents).toBe(1250);
  });

  it('ignores userId in the body', async () => {
    const other = await signedInAgent(app);
    await patch({ userId: other.user.id, note: 'still mine' });

    expect((await agent.get('/api/transactions')).body.transactions).toHaveLength(1);
  });
});

describe('DELETE /api/transactions/:id (US-4 AC2)', () => {
  it('removes it from the database and the list', async () => {
    const res = await remove();

    expect(res.status).toBe(204);
    expect(await Transaction.countDocuments()).toBe(0);
    expect((await agent.get('/api/transactions')).body.transactions).toEqual([]);
  });

  it('returns 404 when deleting it a second time', async () => {
    await remove();
    const res = await remove();

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'Transaction not found' });
  });
});

describe("another user's transaction (US-4 AC3)", () => {
  it('cannot be edited: 404 and unchanged', async () => {
    const other = await signedInAgent(app);
    const res = await patch({ amount: '999' }, tx.id, other.agent);

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'Transaction not found' });
    expect((await Transaction.findById(tx.id)).amountCents).toBe(1250);
  });

  it('cannot be deleted: 404 and still there', async () => {
    const other = await signedInAgent(app);
    const res = await remove(tx.id, other.agent);

    expect(res.status).toBe(404);
    expect(await Transaction.countDocuments()).toBe(1);
  });
});

describe('bad ids and logged-out requests', () => {
  it.each(['abc', 'not-an-object-id', '000000000000000000000000'])('returns 404, not 500, for id %s', async (id) => {
    expect((await patch({ amount: '1' }, id)).status).toBe(404);
    expect((await remove(id)).status).toBe(404);
  });

  it('returns 401 when logged out', async () => {
    expect((await request(app).patch(`/api/transactions/${tx.id}`).send({ amount: '1' })).status).toBe(401);
    expect((await request(app).delete(`/api/transactions/${tx.id}`)).status).toBe(401);
    expect(await Transaction.countDocuments()).toBe(1);
  });
});
