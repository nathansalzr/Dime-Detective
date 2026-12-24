import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import mongoose from 'mongoose';
import request from 'supertest';
import { createSessionStore } from '../src/config/session.js';
import { signedInAgent, testApp } from './helpers.js';
import { clearTestDB, closeTestDB, connectTestDB } from './setup-db.js';

// The same session store the real server uses.
const PASSWORD = 'correct horse battery';
const DAY = 24 * 60 * 60 * 1000;
let app;
let sessions;
let store;

beforeAll(async () => {
  await connectTestDB();
  store = createSessionStore(mongoose.connection.getClient());
  app = testApp({ sessionStore: store });
  sessions = mongoose.connection.collection('sessions');
});
afterEach(async () => {
  await clearTestDB();
  await sessions.deleteMany({});
});
afterAll(closeTestDB);

const isLoggedIn = async (agent) => (await agent.get('/api/auth/me')).status === 200;

async function secondBrowser({ email }) {
  const agent = request.agent(app);
  expect((await agent.post('/api/auth/login').send({ email, password: PASSWORD })).status).toBe(200);
  return agent;
}

describe('changing the password', () => {
  const change = (agent, currentPassword = PASSWORD) =>
    agent.post('/api/auth/me/password').send({ currentPassword, newPassword: 'battery staple correct' });

  it('logs out every other browser, but not this one', async () => {
    const { agent, user } = await signedInAgent(app, { password: PASSWORD });
    const phone = await secondBrowser(user);
    const laptop = await secondBrowser(user);

    expect((await change(agent)).status).toBe(204);

    expect(await isLoggedIn(agent)).toBe(true);
    expect(await isLoggedIn(phone)).toBe(false);
    expect(await isLoggedIn(laptop)).toBe(false);
  });

  it("leaves other people's sessions alone", async () => {
    const { agent } = await signedInAgent(app, { password: PASSWORD });
    const other = await signedInAgent(app, { password: PASSWORD });

    await change(agent);

    expect(await isLoggedIn(other.agent)).toBe(true);
  });

  it('logs nobody out when the current password was wrong', async () => {
    const { agent, user } = await signedInAgent(app, { password: PASSWORD });
    const phone = await secondBrowser(user);

    expect((await change(agent, 'not my password')).status).toBe(400);

    expect(await isLoggedIn(phone)).toBe(true);
  });
});

describe('things that happen during a password change', () => {
  const NEW = 'battery staple correct';

  it('refuses a login that checked the old password just before the change', async () => {
    const { agent, user } = await signedInAgent(app, { password: PASSWORD });
    const attacker = request.agent(app);
    // The password changes after the login was checked, right before its session is saved.
    const save = store.set;
    store.set = async (...args) => {
      store.set = save;
      const res = await agent.post('/api/auth/me/password').send({ currentPassword: PASSWORD, newPassword: NEW });
      expect(res.status).toBe(204);
      save.apply(store, args);
    };

    const res = await attacker.post('/api/auth/login').send({ email: user.email, password: PASSWORD });

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: 'Invalid email or password' });
    expect(await isLoggedIn(attacker)).toBe(false);
    expect(await isLoggedIn(agent)).toBe(true);
  });

  it('lets only one of two changes at once through', async () => {
    let duringCheck = async () => {};
    const slowApp = testApp({
      sessionStore: store,
      isLeakedPassword: async () => {
        const run = duringCheck;
        duringCheck = async () => {};
        await run();
        return false;
      },
    });
    const { agent, user } = await signedInAgent(slowApp, { password: PASSWORD });
    const other = request.agent(slowApp);
    await other.post('/api/auth/login').send({ email: user.email, password: PASSWORD });
    const change = (as, newPassword) => as.post('/api/auth/me/password').send({ currentPassword: PASSWORD, newPassword });
    duringCheck = async () => expect((await change(agent, NEW)).status).toBe(204);

    const second = await change(other, 'some other password');

    expect(second.status).toBe(400);
    expect((await request(slowApp).post('/api/auth/login').send({ email: user.email, password: NEW })).status).toBe(200);
  });

  it('is no error for a request whose session was just deleted', async () => {
    const err = await new Promise((resolve) => store.touch('no-such-session', { cookie: {} }, resolve));
    expect(err ?? null).toBeNull();
  });
});

describe('session age', () => {
  const startedDaysAgo = (days) => sessions.updateMany({}, { $set: { 'session.startedAt': Date.now() - days * DAY } });

  it('ends a session 30 days after login, even one in constant use', async () => {
    const { agent } = await signedInAgent(app);
    await startedDaysAgo(29);
    expect(await isLoggedIn(agent)).toBe(true);

    await startedDaysAgo(31);
    const res = await agent.get('/api/transactions');

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: 'Not logged in' });
    expect(await sessions.countDocuments()).toBe(0);
  });

  it('asks people with a session from before this rule to log in again', async () => {
    const { agent } = await signedInAgent(app);
    // how sessions used to be stored: as text, without a start
    for (const { _id, session } of await sessions.find().toArray()) {
      delete session.startedAt;
      await sessions.updateOne({ _id }, { $set: { session: JSON.stringify(session) } });
    }

    expect((await agent.get('/api/auth/me')).status).toBe(401);
  });
});
