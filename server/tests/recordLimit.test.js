import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from 'vitest';
import mongoose from 'mongoose';
import Bill from '../src/models/Bill.js';
import Budget from '../src/models/Budget.js';
import Goal from '../src/models/Goal.js';
import Transaction from '../src/models/Transaction.js';
import { signedInAgent, testApp } from './helpers.js';
import { clearTestDB, closeTestDB, connectTestDB } from './setup-db.js';

const app = testApp();
let agent;
let userId;

beforeAll(connectTestDB);
beforeEach(async () => {
  const signedIn = await signedInAgent(app);
  agent = signedIn.agent;
  userId = new mongoose.Types.ObjectId(signedIn.user.id);
});
afterEach(clearTestDB);
afterAll(closeTestDB);

// Straight into the database, because adding thousands through the API takes too long.
const fill = (Model, count) =>
  Model.collection.insertMany(Array.from({ length: count }, (_, i) => ({ userId, name: `n${i}`, category: `c${i}`, period: '2026-01', requestId: `saved-before-${i}` })));

const KINDS = [
  ['transactions', '10,000', Transaction, { amount: '5', type: 'expense', category: 'Food', date: '2026-12-01' }],
  ['bills', '200', Bill, { name: 'Rent', amount: '5', dueDate: '2026-12-01', frequency: 'monthly' }],
  ['goals', '200', Goal, { name: 'Trip', targetAmount: '5', deadline: '2026-12-01' }],
  ['budgets', '1,000', Budget, { category: 'Food', limit: '5', period: '2026-12' }],
];

it.each(KINDS)('refuses more %s than %s', async (kind, most, Model, body) => {
  await fill(Model, Number(most.replace(',', '')) - 1);
  const last = await agent.post(`/api/${kind}`).send(body);
  expect(last.status).toBe(201);

  const res = await agent.post(`/api/${kind}`).send({ ...body, name: 'Other', category: 'Other' });
  expect(res.status).toBe(400);
  expect(res.body.error).toBe(`You can have up to ${most} ${kind}. Delete some to add more.`);

  const other = await signedInAgent(app);
  expect((await other.agent.post(`/api/${kind}`).send(body)).status).toBe(201);
});

it('still answers a repeated request, and refuses to pay a bill, at the limit', async () => {
  const bill = (await agent.post('/api/bills').send(KINDS[1][3])).body.bill;
  await fill(Transaction, 9_999);
  const body = { ...KINDS[0][3], requestId: 'the-last-one' };
  expect((await agent.post('/api/transactions').send(body)).status).toBe(201);
  expect((await agent.post('/api/transactions').send(body)).status).toBe(200);

  const paid = await agent.post(`/api/bills/${bill.id}/pay`).send({ requestId: 'pay-the-rent' });
  expect(paid.status).toBe(400);
  expect((await agent.get('/api/bills')).body.overdue.concat((await agent.get('/api/bills')).body.upcoming)[0].dueDate).toBe(bill.dueDate);
});
