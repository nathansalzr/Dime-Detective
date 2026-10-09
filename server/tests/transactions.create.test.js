import { describe, it, expect, beforeAll, afterEach, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import Transaction from '../src/models/Transaction.js';
import { DEMO_USER_ID } from '../src/config/demoUser.js';
import { connectTestDB, clearTestDB, closeTestDB } from './setup-db.js';

const app = createApp();

beforeAll(connectTestDB);
afterEach(clearTestDB);
afterAll(closeTestDB);

const valid = { amount: '12.50', type: 'expense', category: 'Food', date: '2026-10-09' };
const post = (overrides) => request(app).post('/api/transactions').send({ ...valid, ...overrides });

const AMOUNT = 'amount must be a positive number with at most 2 decimals (e.g. 12.50)';
const TYPE = "type must be 'income' or 'expense'";
const CATEGORY = 'category is required (max 50 characters)';
const DATE = 'date must be a valid date (YYYY-MM-DD)';
const NOTE = 'note must be text (max 200 characters)';

describe('POST /api/transactions', () => {
  it('saves a valid transaction', async () => {
    const res = await post({ note: 'lunch' });

    expect(res.status).toBe(201);
    expect(res.body.transaction).toMatchObject({ amountCents: 1250, category: 'Food', date: '2026-10-09', note: 'lunch' });
    expect(await Transaction.countDocuments()).toBe(1);
  });

  it.each([
    ['12.5', 1250],
    [7, 700],
  ])('converts %j to %i cents', async (amount, cents) => {
    const res = await post({ amount });

    expect(res.body.transaction.amountCents).toBe(cents);
  });

  it.each([
    [{ amount: '' }, AMOUNT],
    [{ amount: '0' }, AMOUNT],
    [{ amount: '-5' }, AMOUNT],
    [{ amount: 'abc' }, AMOUNT],
    [{ amount: '12.345' }, AMOUNT],
    [{ amount: ['12.50'] }, AMOUNT],
    [{ type: 'refund' }, TYPE],
    [{ category: '   ' }, CATEGORY],
    [{ date: '2026-02-30' }, DATE],
    [{ note: 'x'.repeat(201) }, NOTE],
  ])('rejects %j', async (overrides, message) => {
    const res = await post(overrides);

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: message });
    expect(await Transaction.countDocuments()).toBe(0);
  });

  it('ignores userId in the body', async () => {
    const res = await post({ userId: '66aaaaaaaaaaaaaaaaaaaaaa' });

    const saved = await Transaction.findById(res.body.transaction.id);
    expect(saved.userId.equals(DEMO_USER_ID)).toBe(true);
  });
});
