import { readdirSync } from 'node:fs';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import mongoose from 'mongoose';
import request from 'supertest';
import { createSessionStore } from '../src/config/session.js';
import AuthToken from '../src/models/AuthToken.js';
import Bill from '../src/models/Bill.js';
import InsightFeedback from '../src/models/InsightFeedback.js';
import Transaction from '../src/models/Transaction.js';
import User from '../src/models/User.js';
import { jobsDone } from '../src/services/background.js';
import { saveFeedback } from '../src/services/caseFiles/feedback.js';
import { createToken } from '../src/services/tokens.js';
import { signedInAgent, testApp } from './helpers.js';
import { clearTestDB, closeTestDB, connectTestDB } from './setup-db.js';

const FINDING = 'category-high.0123456789abcdef.2026-12';
const PASSWORD = 'correct horse battery';

let app;
let outbox;
let store;
let dana;
let sam;
const sessions = () => mongoose.connection.collection('sessions');
const remove = (agent, password = PASSWORD) => agent.delete('/api/auth/me').send({ password });
const ownModels = () => Object.values(mongoose.models).filter((Model) => Model.schema.path('userId'));

// One record in every collection that belongs to a user, whatever its fields are.
async function fill({ id, email }) {
  const userId = new mongoose.Types.ObjectId(id);
  for (const Model of ownModels()) {
    if (Model !== AuthToken) await Model.collection.insertOne({ userId, name: id, category: id, requestId: id, findingId: id });
  }
  await createToken('reset', { email, userId });
  await createToken('signup', { email }); // has no userId, only the address
}

// Everything in the database that names this user.
async function leftOf({ id }) {
  const userId = new mongoose.Types.ObjectId(id);
  const left = {};
  for (const { name } of await mongoose.connection.db.listCollections().toArray()) {
    const filter = { $or: [{ userId }, { _id: userId }, { 'session.userId': id }] };
    left[name] = await mongoose.connection.collection(name).countDocuments(filter);
  }
  return Object.fromEntries(Object.entries(left).filter(([, count]) => count > 0));
}

beforeAll(async () => {
  await connectTestDB();
  await User.init();
  for (const file of readdirSync(new URL('../src/models/', import.meta.url))) await import(`../src/models/${file}`);
  store = createSessionStore(mongoose.connection.getClient());
  app = testApp({ sessionStore: store, sendEmail: async (email) => void outbox.push(email) });
});
beforeEach(async () => {
  outbox = [];
  dana = await signedInAgent(app, { password: PASSWORD });
  sam = await signedInAgent(app, { password: PASSWORD });
  await fill(dana.user);
  await fill(sam.user);
});
afterEach(async () => {
  await jobsDone(1000);
  vi.restoreAllMocks();
  await clearTestDB();
  await sessions().deleteMany({});
});
afterAll(closeTestDB);

describe('DELETE /api/auth/me', () => {
  it('leaves nothing of the user, in any collection, and nothing of anyone else is touched', async () => {
    const before = await leftOf(sam.user);
    expect(Object.keys(await leftOf(dana.user)).sort()).toEqual(Object.keys(before).sort());
    expect(Object.keys(before)).toHaveLength(8); // six kinds of records, the user and a session

    const res = await remove(dana.agent);

    expect(res.status).toBe(204);
    expect(res.headers['set-cookie'][0]).toMatch(/dd\.sid=;/);
    expect(await leftOf(dana.user)).toEqual({});
    expect(await leftOf(sam.user)).toEqual(before);
    expect(await AuthToken.countDocuments()).toBe(2); // both of Sam's
    expect((await dana.agent.get('/api/auth/me')).status).toBe(401);
    expect((await sam.agent.get('/api/auth/me')).status).toBe(200);
  });

  it('logs out every browser, and the address can sign up again', async () => {
    const phone = request.agent(app);
    await phone.post('/api/auth/login').send({ email: dana.user.email, password: PASSWORD });
    await remove(dana.agent);
    expect((await phone.get('/api/transactions')).status).toBe(401);
    expect((await signedInAgent(app, { email: dana.user.email })).user.id).not.toBe(dana.user.id);
  });

  it.each(['not my password', '', undefined, { $gt: '' }])('deletes nothing with the password %j', async (password) => {
    const before = await leftOf(dana.user);
    const res = await dana.agent.delete('/api/auth/me').send({ password });
    expect(res.status).toBe(400);
    expect(await leftOf(dana.user)).toEqual(before);
    expect((await dana.agent.get('/api/auth/me')).status).toBe(200);
  });

  it('needs a login', async () => {
    expect((await remove(request(app))).status).toBe(401);
  });

  it('limits wrong passwords, together with the password change', async () => {
    const limited = testApp({ sessionStore: store, limits: true });
    const agent = request.agent(limited);
    await agent.post('/api/auth/login').send({ email: dana.user.email, password: PASSWORD });
    for (let i = 0; i < 5; i += 1) expect((await remove(agent, 'wrong')).status).toBe(400);
    expect((await remove(agent)).status).toBe(429);
    expect((await agent.post('/api/auth/me/password').send({ currentPassword: PASSWORD, newPassword: 'battery staple correct' })).status).toBe(429);
  });

  it('can be tried again after a failure halfway', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(Bill, 'deleteMany').mockRejectedValueOnce(new Error('database is away'));
    expect((await remove(dana.agent)).status).toBe(500);

    const again = request.agent(app);
    expect((await again.post('/api/auth/login').send({ email: dana.user.email, password: PASSWORD })).status).toBe(200);
    expect((await remove(again)).status).toBe(204);
    expect(await leftOf(dana.user)).toEqual({});
  });

  it('tells the owner by email', async () => {
    await remove(dana.agent, 'wrong');
    await jobsDone(1000);
    expect(outbox).toEqual([]);
    await remove(dana.agent);
    await jobsDone(1000);
    expect(outbox.map((email) => [email.to, email.subject])).toEqual([[dana.user.email, 'Your Dime Detective account was deleted']]);
  });

  it('refuses when this browser is now logged in as someone else', async () => {
    const before = await leftOf(sam.user);
    const res = await sam.agent.delete('/api/auth/me').send({ password: PASSWORD, userId: dana.user.id });
    expect(res.status).toBe(400);
    expect(await leftOf(sam.user)).toEqual(before);
  });

  // Each of these passed the login check before the deletion and saves only after it is over.
  it.each([
    ['transactions', 'Transaction', { amount: '5', type: 'expense', category: 'Food', date: '2026-12-01' }],
    ['bills', 'Bill', { name: 'Rent', amount: '5', dueDate: '2026-12-01', frequency: 'monthly' }],
    ['goals', 'Goal', { name: 'Trip', targetAmount: '5', deadline: '2026-12-01' }],
    ['budgets', 'Budget', { category: 'Food', limit: '5', period: '2026-12' }],
  ])('keeps nothing of a request for %s that was still running', async (kind, model, body) => {
    const Model = mongoose.models[model];
    const { create } = Model;
    const phone = request.agent(app);
    await phone.post('/api/auth/login').send({ email: dana.user.email, password: PASSWORD });
    vi.spyOn(Model, 'create').mockImplementation(async (...args) => {
      expect((await remove(dana.agent)).status).toBe(204);
      return create.apply(Model, args);
    });
    expect((await phone.post(`/api/${kind}`).send(body)).status).toBe(401);
    expect(await leftOf(dana.user)).toEqual({});
  });

  it('keeps nothing of a bill payment or a Case Files answer that was still running', async () => {
    const userId = new mongoose.Types.ObjectId(dana.user.id);
    await User.deleteOne({ _id: userId });
    const bill = await Bill.create({ userId, name: 'Rent', amountCents: 5, dueDate: new Date(), frequency: 'monthly' });
    await Transaction.deleteMany({ userId });
    expect((await dana.agent.post(`/api/bills/${bill.id}/pay`).send({ requestId: 'pay-the-rent' })).status).toBe(401);
    expect(await Transaction.countDocuments({ userId })).toBe(0);

    await InsightFeedback.deleteMany({ userId });
    await expect(saveFeedback(dana.user.id, { findingId: FINDING, verdict: 'useful' })).rejects.toThrow('Not logged in');
    expect(await InsightFeedback.countDocuments({ userId })).toBe(0);
  });

  it('ends a session that was opened during the deletion', async () => {
    const deleteUser = User.deleteOne;
    vi.spyOn(User, 'deleteOne').mockImplementation(async (...args) => {
      await sessions().insertOne({ _id: 'late', session: { userId: dana.user.id } });
      return deleteUser.apply(User, args);
    });
    expect((await remove(dana.agent)).status).toBe(204);
    expect(await leftOf(dana.user)).toEqual({});
  });

  it('counts as done when only the second round fails at first, and tries that again', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const deleteUser = User.deleteOne;
    vi.spyOn(User, 'deleteOne').mockImplementation(async (...args) => {
      await sessions().insertOne({ _id: 'late', session: { userId: dana.user.id } });
      await Bill.collection.insertOne({ userId: new mongoose.Types.ObjectId(dana.user.id) });
      vi.spyOn(Bill, 'deleteMany').mockRejectedValueOnce(new Error('database is away'));
      vi.spyOn(store, 'endAll').mockRejectedValueOnce(new Error('database is away'));
      return deleteUser.apply(User, args);
    });
    expect((await remove(dana.agent)).status).toBe(204);
    expect(await leftOf(dana.user)).toEqual({});
  });

  it('also removes a record that was being saved in another tab', async () => {
    const deleteUser = User.deleteOne;
    vi.spyOn(User, 'deleteOne').mockImplementation(async (...args) => {
      await Transaction.collection.insertOne({ userId: new mongoose.Types.ObjectId(dana.user.id) });
      return deleteUser.apply(User, args);
    });
    expect((await remove(dana.agent)).status).toBe(204);
    expect(await leftOf(dana.user)).toEqual({});
  });
});
