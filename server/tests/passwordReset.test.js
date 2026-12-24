import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import mongoose from 'mongoose';
import request from 'supertest';
import { createSessionStore } from '../src/config/session.js';
import AuthToken from '../src/models/AuthToken.js';
import LoginAttempt from '../src/models/LoginAttempt.js';
import User from '../src/models/User.js';
import { jobsDone } from '../src/services/background.js';
import { createToken } from '../src/services/tokens.js';
import { signUp, testApp } from './helpers.js';
import { clearTestDB, closeTestDB, connectTestDB } from './setup-db.js';

const SITE = 'https://dime.example';
const OLD = 'correct horse battery';
const NEW = 'battery staple correct';
const dana = { name: 'Dana', email: 'dana@example.com', password: OLD };
const BAD_LINK = 'This link has expired or was already used. Ask for a new one.';

let outbox;
let store;
let app;
const makeApp = (options) => testApp({ siteUrl: SITE, sessionStore: store, sendEmail: async (email) => void outbox.push(email), ...options });

const forgot = (email = dana.email, to = app) => request(to).post('/api/auth/password/forgot').send({ email });
const reset = (token, password = NEW, to = app) => request(to).post('/api/auth/password/reset').send({ token, password });
const login = (password, to = app, agent = request(to)) => agent.post('/api/auth/login').send({ email: dana.email, password });
const resetToken = async () => createToken('reset', { email: dana.email, userId: (await User.findByEmail(dana.email))._id });

beforeAll(async () => {
  await connectTestDB();
  await User.init();
  store = createSessionStore(mongoose.connection.getClient());
  app = makeApp();
});
beforeEach(async () => {
  outbox = [];
  await signUp(app, dana);
});
afterEach(async () => {
  vi.restoreAllMocks();
  await jobsDone(1000);
  await clearTestDB();
  await mongoose.connection.collection('sessions').deleteMany({});
});
afterAll(closeTestDB);

describe('asking for a reset link', () => {
  it('sends a link that works for 30 minutes', async () => {
    expect((await forgot(' Dana@Example.com ')).status).toBe(202);
    await jobsDone(1000);
    expect(outbox).toHaveLength(1);
    expect(outbox[0].to).toBe(dana.email);
    const token = outbox[0].text.match(new RegExp(`${SITE}/reset-password#([\\w-]{43})\\s`))[1];
    const { expiresAt } = await AuthToken.findOne();
    expect(expiresAt - Date.now()).toBeGreaterThan(29 * 60_000);
    expect(expiresAt - Date.now()).toBeLessThanOrEqual(30 * 60_000);
    expect((await reset(token)).status).toBe(204);
  });

  it('answers the same for an unknown address, before looking, and sends nothing', async () => {
    const known = await forgot();
    await jobsDone(1000);
    outbox = [];
    let lookedUp;
    const find = vi.spyOn(User, 'findByEmail').mockImplementation(() => new Promise((resolve) => { lookedUp = resolve; }));
    const unknown = await forgot('nobody@example.com');
    lookedUp(null);
    find.mockRestore();
    await jobsDone(1000);

    expect([unknown.status, unknown.body]).toEqual([known.status, known.body]);
    expect(outbox).toEqual([]);
    expect(await AuthToken.countDocuments({ kind: 'reset' })).toBe(1);
  });

  it('refuses something that is not an email', async () => {
    expect((await forgot({ $gt: '' })).status).toBe(400);
  });

  it('is limited to ten an hour from one place, whatever the address', async () => {
    const limited = makeApp({ limits: true });
    for (let i = 0; i < 10; i += 1) expect((await forgot(`nobody${i}@example.com`, limited)).status).toBe(202);
    expect((await forgot('another@example.com', limited)).status).toBe(429);
  });

  it('allows twenty tries of a link in 15 minutes from one place', async () => {
    const limited = makeApp({ limits: true });
    for (let i = 0; i < 20; i += 1) expect((await reset(undefined, null, limited)).status).toBe(400);
    expect((await reset(undefined, null, limited)).status).toBe(429);
  });

  it('is limited the same way for known and unknown addresses', async () => {
    const limited = makeApp({ limits: true });
    for (const email of [dana.email, 'nobody@example.com']) {
      expect((await forgot(email, limited)).status).toBe(202);
      expect((await forgot(email, limited)).status).toBe(429);
    }
  });
});

describe('choosing a new password', () => {
  it('replaces the old one, opens no session, and tells the owner', async () => {
    const res = await reset(await resetToken());
    expect(res.status).toBe(204);
    expect(res.headers['set-cookie']).toBeUndefined();
    expect((await login(OLD)).status).toBe(401);
    expect((await login(NEW)).status).toBe(200);
    await jobsDone(1000);
    expect(outbox.map((email) => [email.to, email.subject])).toEqual([[dana.email, 'Your Dime Detective password was changed']]);
    expect(outbox[0].text).not.toContain('#');
  });

  it('logs out every browser', async () => {
    const browsers = [request.agent(app), request.agent(app)];
    for (const agent of browsers) await login(OLD, app, agent);
    for (const agent of browsers) expect((await agent.get('/api/auth/me')).status).toBe(200);
    await reset(await resetToken());
    for (const agent of browsers) expect((await agent.get('/api/auth/me')).status).toBe(401);
  });

  it('works once, even when pressed twice', async () => {
    const token = await resetToken();
    const answers = await Promise.all([reset(token), reset(token)]);
    expect(answers.map((res) => res.status).sort()).toEqual([204, 400]);
    expect((await reset(token)).body.error).toBe(BAD_LINK);
  });

  it('is too late after 31 minutes', async () => {
    const token = await resetToken();
    await AuthToken.updateOne({}, { expiresAt: new Date(Date.now() - 60_000) });
    expect((await reset(token)).body.error).toBe(BAD_LINK);
    expect((await login(OLD)).status).toBe(200);
  });

  it('does not use up the link when the password is refused', async () => {
    const picky = makeApp({ isLeakedPassword: async (password) => password === 'leaked long password' });
    const token = await resetToken();
    for (const bad of ['short', null, 'leaked long password']) expect((await reset(token, bad, picky)).status).toBe(400);
    expect((await reset(token, NEW, picky)).status).toBe(204);
  });

  it('refuses links made for something else, and reset links elsewhere', async () => {
    const { _id: userId } = await User.findOne();
    for (const kind of ['signup', 'verify']) {
      expect((await reset(await createToken(kind, { email: dana.email, userId }))).body.error).toBe(BAD_LINK);
    }
    const token = await resetToken();
    expect((await request(app).post('/api/auth/verify').send({ token })).status).toBe(400);
    expect((await request(app).post('/api/auth/signup/finish').send({ token, name: 'X', password: NEW })).status).toBe(400);
  });

  it('ends the wait after wrong passwords', async () => {
    const limited = makeApp({ limits: true });
    for (let i = 0; i < 5; i += 1) await login('wrong', limited);
    expect((await login(OLD, limited)).status).toBe(429);
    await reset(await resetToken(), NEW, limited);
    expect((await login(NEW, limited)).status).toBe(200);
  });

  it('also verifies the email, because the link was sent there', async () => {
    await User.updateOne({}, { $unset: { emailVerifiedAt: '' } });
    await reset(await resetToken());
    expect((await login(NEW)).status).toBe(200);
  });

  it('refuses the link of an account that is gone', async () => {
    const token = await resetToken();
    await User.deleteMany({});
    expect((await reset(token)).body.error).toBe(BAD_LINK);
  });

  it('changes nothing when the browsers cannot be logged out, so the link can be tried again', async () => {
    const thief = request.agent(app);
    await login(OLD, app, thief);
    const token = await resetToken();
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const endAll = vi.spyOn(store, 'endAll').mockRejectedValueOnce(new Error('database is away'));

    expect((await reset(token)).status).toBe(500);
    expect((await login(OLD)).status).toBe(200);
    expect((await reset(token)).status).toBe(204);
    expect((await thief.get('/api/auth/me')).status).toBe(401);
    endAll.mockRestore();
    log.mockRestore();
  });

  it('counts as done, and tells the owner, when only the tidying up fails', async () => {
    const thief = request.agent(app);
    await login(OLD, app, thief);
    const token = await resetToken();
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const clear = vi.spyOn(LoginAttempt, 'deleteOne').mockRejectedValue(new Error('database is away'));

    expect((await reset(token)).status).toBe(204);
    clear.mockRestore();
    log.mockRestore();
    await jobsDone(1000);
    expect(outbox).toHaveLength(1);
    expect((await thief.get('/api/auth/me')).status).toBe(401);
  });

  it('refuses a login that checked the old password just before the reset', async () => {
    const token = await resetToken();
    const thief = request.agent(app);
    const save = store.set;
    store.set = async (...args) => {
      store.set = save;
      expect((await reset(token)).status).toBe(204);
      save.apply(store, args);
    };
    expect((await login(OLD, app, thief)).status).toBe(401);
    expect((await thief.get('/api/auth/me')).status).toBe(401);
  });

  it('ends another link that was made in the meantime', async () => {
    let other;
    const token = await resetToken();
    const use = AuthToken.findOneAndDelete;
    const used = vi.spyOn(AuthToken, 'findOneAndDelete').mockImplementation(async (...args) => {
      const link = await use.apply(AuthToken, args);
      other = await resetToken();
      return link;
    });
    expect((await reset(token)).status).toBe(204);
    used.mockRestore();
    expect((await reset(other, 'some other password')).body.error).toBe(BAD_LINK);
  });

  it('can be asked for again right after the password was changed in Settings', async () => {
    const limited = makeApp({ limits: true });
    const agent = request.agent(limited);
    await login(OLD, limited, agent);
    expect((await forgot(dana.email, limited)).status).toBe(202);
    expect((await forgot(dana.email, limited)).status).toBe(429);
    await agent.post('/api/auth/me/password').send({ currentPassword: OLD, newPassword: NEW });
    expect((await forgot(dana.email, limited)).status).toBe(202);
  });

  it('refuses an open reset link once the password was changed in Settings', async () => {
    const agent = request.agent(app);
    await login(OLD, app, agent);
    const token = await resetToken();
    expect((await agent.post('/api/auth/me/password').send({ currentPassword: OLD, newPassword: NEW })).status).toBe(204);
    expect((await reset(token, 'some other password')).body.error).toBe(BAD_LINK);
  });
});
