import { describe, it, expect, beforeAll, afterEach, afterAll } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { createApp } from '../src/app.js';
import Transaction from '../src/models/Transaction.js';
import { DEMO_USER_ID } from '../src/config/demoUser.js';
import { connectTestDB, clearTestDB, closeTestDB } from './setup-db.js';

const app = createApp();

beforeAll(connectTestDB);
afterEach(clearTestDB);
afterAll(closeTestDB);

const insert = (note, date, createdAt, userId = DEMO_USER_ID) =>
  Transaction.create({
    userId,
    amountCents: 100,
    type: 'expense',
    category: 'Food',
    note,
    date: new Date(date),
    createdAt: new Date(createdAt),
  });

const notes = async () => {
  const res = await request(app).get('/api/transactions');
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

  it("skips other users' transactions", async () => {
    await insert('mine', '2026-10-01', '2026-10-01T10:00:00Z');
    await insert('theirs', '2026-10-01', '2026-10-01T11:00:00Z', new mongoose.Types.ObjectId());

    expect(await notes()).toEqual(['mine']);
  });
});
