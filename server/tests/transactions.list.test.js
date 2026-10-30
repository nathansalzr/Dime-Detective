import { describe, it, expect, beforeAll, beforeEach, afterEach, afterAll } from 'vitest';
import request from 'supertest';
import Transaction from '../src/models/Transaction.js';
import { connectTestDB, clearTestDB, closeTestDB } from './setup-db.js';
import { testApp, signedInAgent } from './helpers.js';

const app = testApp();
let agent;
let user;

beforeAll(connectTestDB);
beforeEach(async () => {
  ({ agent, user } = await signedInAgent(app));
});
afterEach(clearTestDB);
afterAll(closeTestDB);

const insert = (note, date, createdAt, userId = user.id) =>
  Transaction.create({
    userId,
    amountCents: 100,
    type: 'expense',
    category: 'Food',
    note,
    date: new Date(date),
    createdAt: new Date(createdAt),
  });

const notes = async (as = agent) => {
  const res = await as.get('/api/transactions');
  return res.body.transactions.map((t) => t.note);
};

describe('GET /api/transactions', () => {
  it('lists newest date first, then newest created first', async () => {
    await insert('old', '2026-10-01', '2026-10-01T10:00:00Z');
    await insert('same day first', '2026-10-09', '2026-10-09T10:00:00Z');
    await insert('same day second', '2026-10-09', '2026-10-09T11:00:00Z');

    expect(await notes()).toEqual(['same day second', 'same day first', 'old']);
  });

  it('returns an empty list', async () => {
    expect(await notes()).toEqual([]);
  });

  it("only shows the logged-in user's transactions", async () => {
    const other = await signedInAgent(app);
    await insert('mine', '2026-10-01', '2026-10-01T10:00:00Z');
    await insert('theirs', '2026-10-01', '2026-10-01T11:00:00Z', other.user.id);

    expect(await notes()).toEqual(['mine']);
    expect(await notes(other.agent)).toEqual(['theirs']);
  });

  it('returns 401 when logged out', async () => {
    const res = await request(app).get('/api/transactions');

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: 'Not logged in' });
  });
});
