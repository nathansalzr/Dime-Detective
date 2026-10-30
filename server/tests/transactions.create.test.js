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

const valid = { amount: '12.50', type: 'expense', category: 'Food', date: '2026-10-09' };
const post = (overrides) => agent.post('/api/transactions').send({ ...valid, ...overrides });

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

  it('saves it for the logged-in user and ignores userId in the body', async () => {
    const res = await post({ userId: '66aaaaaaaaaaaaaaaaaaaaaa' });

    const saved = await Transaction.findById(res.body.transaction.id);
    expect(saved.userId.toString()).toBe(user.id);
  });

  it('returns 401 and saves nothing when logged out', async () => {
    const res = await request(app).post('/api/transactions').send(valid);

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: 'Not logged in' });
    expect(await Transaction.countDocuments()).toBe(0);
  });
});

describe('POST /api/transactions with a requestId (no duplicates)', () => {
  const requestId = '3f6c2a1e-8d4b-4c2f-9a7e-1b2c3d4e5f60';

  beforeAll(() => Transaction.init()); // wait for the unique requestId index

  it('saves once; a repeat with the same requestId returns the first one', async () => {
    const first = await post({ requestId });
    const repeat = await post({ requestId });

    expect(first.status).toBe(201);
    expect(repeat.status).toBe(200);
    expect(repeat.body.transaction.id).toBe(first.body.transaction.id);
    expect(await Transaction.countDocuments()).toBe(1);
  });

  it('saves once when two copies arrive at the same moment', async () => {
    const results = await Promise.all([post({ requestId }), post({ requestId }), post({ requestId })]);

    expect(new Set(results.map((r) => r.body.transaction.id)).size).toBe(1);
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(await Transaction.countDocuments()).toBe(1);
  });

  it('treats different requestIds as different transactions', async () => {
    await post({ requestId });
    await post({ requestId: 'a-different-request-id' });

    expect(await Transaction.countDocuments()).toBe(2);
  });

  it("doesn't share requestIds between users", async () => {
    const other = await signedInAgent(app);
    await post({ requestId });
    const theirs = await other.agent.post('/api/transactions').send({ ...valid, requestId });

    expect(theirs.status).toBe(201);
    expect(await Transaction.countDocuments()).toBe(2);
  });

  it('still allows adds without a requestId', async () => {
    await post();
    await post();

    expect(await Transaction.countDocuments()).toBe(2);
  });

  it.each([['short'], ['has spaces in it'], [{ $ne: null }], ['x'.repeat(65)]])('rejects requestId %j', async (bad) => {
    const res = await post({ requestId: bad });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'requestId must be 8 to 64 letters, digits, or dashes' });
    expect(await Transaction.countDocuments()).toBe(0);
  });
});
