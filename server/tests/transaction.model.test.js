import { describe, it, expect, beforeAll, afterEach, afterAll } from 'vitest';
import Transaction from '../src/models/Transaction.js';
import { DEMO_USER_ID } from '../src/config/demoUser.js';
import { connectTestDB, clearTestDB, closeTestDB } from './setup-db.js';

beforeAll(connectTestDB);
afterEach(clearTestDB);
afterAll(closeTestDB);

const valid = {
  userId: DEMO_USER_ID,
  amountCents: 1250,
  type: 'expense',
  category: 'Food',
  date: new Date('2026-10-09T00:00:00Z'),
};

describe('Transaction', () => {
  it('saves and serializes', async () => {
    const saved = await Transaction.create({ ...valid, note: ' lunch ' });

    expect(saved.toJSON()).toEqual({
      id: saved._id.toString(),
      amountCents: 1250,
      type: 'expense',
      category: 'Food',
      date: '2026-10-09',
      note: 'lunch',
      createdAt: saved.createdAt,
    });
  });

  it.each([
    ['decimal cents', { amountCents: 12.5 }],
    ['zero cents', { amountCents: 0 }],
    ['negative cents', { amountCents: -100 }],
    ['bad type', { type: 'refund' }],
    ['missing category', { category: undefined }],
    ['missing date', { date: undefined }],
  ])('rejects %s', async (_name, bad) => {
    await expect(Transaction.create({ ...valid, ...bad })).rejects.toThrow();
  });
});
