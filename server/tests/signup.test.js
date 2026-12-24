import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import mongoose from 'mongoose';
import request from 'supertest';
import AuthToken from '../src/models/AuthToken.js';
import User from '../src/models/User.js';
import { jobsDone } from '../src/services/background.js';
import { countSignupToday } from '../src/services/emailLimit.js';
import { createToken } from '../src/services/tokens.js';
import { signUp, testApp } from './helpers.js';
import { clearTestDB, closeTestDB, connectTestDB } from './setup-db.js';

const SITE = 'https://dime.example';
const PASSWORD = 'correct horse battery';
const dana = { name: 'Dana', email: 'dana@example.com', password: PASSWORD };

let outbox;
const sendEmail = async (email) => void outbox.push(email);
const makeApp = (options) => testApp({ siteUrl: SITE, sendEmail, ...options });
const app = makeApp();

const start = (email = dana.email, to = app) => request(to).post('/api/auth/signup/start').send({ email });
const finish = (token, rest = {}, to = app) =>
  request(to).post('/api/auth/signup/finish').send({ token, name: dana.name, password: PASSWORD, ...rest });
const login = (to = app) => request(to).post('/api/auth/login').send({ email: dana.email, password: PASSWORD });

// Emails go out after the answer, so wait for them.
async function nextEmail() {
  await vi.waitFor(() => expect(outbox.length).toBeGreaterThan(0));
  return outbox.shift();
}
// Long enough for an email that should not be sent to show up.
async function noEmail() {
  await new Promise((resolve) => setTimeout(resolve, 200));
  expect(outbox).toEqual([]);
}
const linkIn = (email, page) => email.text.match(new RegExp(`${SITE}/${page}#([\\w-]{43})(?:\\s|$)`))?.[1];
const BAD_LINK = 'This link has expired or was already used. Ask for a new one.';

beforeAll(async () => {
  await connectTestDB();
  await User.init();
});
beforeEach(() => {
  outbox = [];
});
afterEach(async () => {
  await jobsDone(1000); // or a late email would turn up in the next test
  await clearTestDB();
});
afterAll(closeTestDB);

describe('asking for a sign-up link', () => {
  it('sends a link to the address, and makes no account yet', async () => {
    const res = await start(' Dana@Example.com ');
    expect(res.status).toBe(202);
    const email = await nextEmail();
    expect(email.to).toBe(dana.email);
    expect(linkIn(email, 'finish-signup')).toBeDefined();
    expect(await User.countDocuments()).toBe(0);
  });

  it('answers exactly the same for an address that has an account, and tells only its owner', async () => {
    const unknown = await start('new@example.com');
    await nextEmail();
    await signUp(app, dana);

    const known = await start();
    expect([known.status, known.body]).toEqual([unknown.status, unknown.body]);
    const email = await nextEmail();
    expect(email.to).toBe(dana.email);
    expect(email.text).toContain('already have an account');
    expect(email.text).toContain(`${SITE}/login`);
    expect(email.text).not.toContain('#');
  });

  it('answers before it looks the address up', async () => {
    let lookedUp;
    const find = vi.spyOn(User, 'findByEmail').mockImplementation(() => new Promise((resolve) => { lookedUp = resolve; }));
    expect((await start()).status).toBe(202);
    lookedUp(null);
    find.mockRestore();
  });

  // The odd ones reach the same inbox as the plain address, which would get around the limits.
  it.each([
    'not-an-email',
    '',
    { $gt: '' },
    'a<dana@example.com>',
    '"a"dana@example.com',
    'dana@example.com,',
    'a,dana@example.com',
    'dana@example.com\u0000',
    'dana@(x)example.com',
  ])('refuses the email %j', async (email) => {
    const res = await start(email);
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('email must be a valid email address');
  });

  it('logs a failed email without the address, and still answers', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const broken = makeApp({ sendEmail: async () => Promise.reject(new Error('The email service answered 500')) });
    expect((await start(dana.email, broken)).status).toBe(202);
    await vi.waitFor(() => expect(log).toHaveBeenCalled());
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/dana|#/);
    log.mockRestore();
  });
});

describe('finishing a sign-up', () => {
  it('makes a verified account with the address from the link, and logs in', async () => {
    await start();
    const token = linkIn(await nextEmail(), 'finish-signup');
    const agent = request.agent(app);
    const res = await agent.post('/api/auth/signup/finish').send({ token, name: 'Dana', password: PASSWORD, email: 'evil@example.com' });

    expect(res.status).toBe(201);
    expect(res.body.user).toMatchObject({ name: 'Dana', email: dana.email });
    expect((await agent.get('/api/auth/me')).status).toBe(200);
    expect((await User.findOne()).emailVerifiedAt).toBeInstanceOf(Date);
  });

  it('works once', async () => {
    const token = await createToken('signup', { email: dana.email });
    expect((await finish(token)).status).toBe(201);
    const again = await finish(token);
    expect([again.status, again.body.error]).toEqual([400, BAD_LINK]);
  });

  it('makes one account when the button is pressed twice', async () => {
    const token = await createToken('signup', { email: dana.email });
    const answers = await Promise.all([finish(token), finish(token)]);
    expect(answers.map((res) => res.status).sort()).toEqual([201, 400]);
    expect(await User.countDocuments()).toBe(1);
  });

  it('keeps the link when the name or password is refused', async () => {
    const picky = makeApp({ isLeakedPassword: async (password) => password === 'leaked long password' });
    const token = await createToken('signup', { email: dana.email });
    for (const bad of [{ password: 'short' }, { name: '' }, { password: 'leaked long password' }]) {
      expect((await finish(token, bad, picky)).status).toBe(400);
    }
    expect((await finish(token, {}, picky)).status).toBe(201);
  });

  it('refuses a link after 24 hours, even if the database has not deleted it yet', async () => {
    const token = await createToken('signup', { email: dana.email });
    const { expiresAt } = await AuthToken.findOne();
    expect(expiresAt - Date.now()).toBeGreaterThan(23.9 * 3600_000);
    expect(expiresAt - Date.now()).toBeLessThanOrEqual(24 * 3600_000);
    await AuthToken.updateOne({}, { expiresAt: new Date(Date.now() - 1) });
    expect((await finish(token)).body.error).toBe(BAD_LINK);
  });

  it('refuses a changed link, and anything that is not one', async () => {
    const token = await createToken('signup', { email: dana.email });
    const changed = (token[0] === 'A' ? 'B' : 'A') + token.slice(1);
    for (const bad of [changed, '', undefined, { $ne: null }, token + 'x']) {
      expect((await finish(bad)).body.error).toBe(BAD_LINK);
    }
  });

  it('refuses the older of two links', async () => {
    const older = await createToken('signup', { email: dana.email });
    const newer = await createToken('signup', { email: dana.email });
    expect((await finish(older)).status).toBe(400);
    expect((await finish(newer)).status).toBe(201);
  });

  it('refuses a link that was made for something else', async () => {
    const user = await User.create({ name: 'Dana', email: dana.email, passwordHash: 'x' });
    expect((await finish(await createToken('verify', { email: dana.email, userId: user._id }))).status).toBe(400);
  });

  it('stores neither the link nor the address in a readable form', async () => {
    const token = await createToken('signup', { email: dana.email });
    const stored = JSON.stringify(await mongoose.connection.collection('authtokens').find().toArray());
    expect(stored).not.toContain(token);
    expect(stored).not.toContain('dana');
    expect(AuthToken.schema.indexes()).toContainEqual([{ expiresAt: 1 }, expect.objectContaining({ expireAfterSeconds: 0 })]);
  });

  it('has replaced the old way to sign up', async () => {
    expect((await request(app).post('/api/auth/signup').send(dana)).status).toBe(404);
  });
});

describe('an account from before emails were verified', () => {
  beforeEach(async () => {
    await signUp(app, dana);
    await User.updateOne({}, { $unset: { emailVerifiedAt: '' } });
  });

  it('gets a link after the right password, and no session until it is used', async () => {
    const refused = await login();
    expect(refused.status).toBe(403);
    expect(refused.body.error).toBe('Verify your email first. Check your inbox for a link.');
    expect(refused.headers['set-cookie']).toBeUndefined();

    const before = await User.findOne();
    const token = linkIn(await nextEmail(), 'verify-email');
    const res = await request(app).post('/api/auth/verify').send({ token });
    expect(res.status).toBe(204);
    expect(res.headers['set-cookie']).toBeUndefined();

    expect((await login()).status).toBe(200);
    expect((await User.findOne()).id).toBe(before.id);
    expect((await request(app).post('/api/auth/verify').send({ token })).body.error).toBe(BAD_LINK);
  });

  it('learns nothing, and gets no email, with a wrong password', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: dana.email, password: 'wrong' });
    expect(res.status).toBe(401);
    await noEmail();
  });

  it('is not emailed again within a minute, but still told what to do', async () => {
    const limited = makeApp({ limits: true });
    expect((await login(limited)).status).toBe(403);
    await nextEmail();
    expect((await login(limited)).status).toBe(403);
    await noEmail();
  });

  it('gets no new session by changing the password in an old one', async () => {
    const agent = request.agent(app);
    await User.updateOne({}, { emailVerifiedAt: new Date() });
    await agent.post('/api/auth/login').send({ email: dana.email, password: PASSWORD });
    await User.updateOne({}, { $unset: { emailVerifiedAt: '' } });

    const res = await agent.post('/api/auth/me/password').send({ currentPassword: PASSWORD, newPassword: 'battery staple correct' });
    expect(res.status).toBe(401);
    expect((await agent.get('/api/auth/me')).status).toBe(401);
  });
});

describe('limits on emails', () => {
  const limited = () => makeApp({ limits: true });

  it('sends one a minute to an address, whether or not it has an account', async () => {
    await signUp(app, dana);
    for (const email of [dana.email, 'new@example.com']) {
      const to = limited();
      expect((await start(email, to)).status).toBe(202);
      const again = await start(email.toUpperCase(), to);
      expect(again.status).toBe(429);
      expect(again.body.error).toMatch(/^Too many attempts\. Try again in (59|60) seconds\.$/);
    }
  });

  it('sends five a day to an address', async () => {
    const waiting = mongoose.connection.collection('emailcounts');
    const to = limited();
    for (let i = 0; i < 5; i += 1) {
      expect((await start(dana.email, to)).status).toBe(202);
      if (i < 4) await waiting.updateMany({}, { $set: { nextAt: new Date(0) } }); // as if a minute had passed
    }
    const sixth = await start(dana.email, to);
    expect(sixth.status).toBe(429);
    expect(sixth.body.error).toBe('Too many attempts. Try again in 24 hours.');
    expect(JSON.stringify(await waiting.find().toArray())).not.toContain('dana');

    await waiting.updateMany({}, { $set: { nextAt: new Date(0), dayEnds: new Date(0) } }); // the next day
    expect((await start(dana.email, to)).status).toBe(202);
    expect((await waiting.findOne()).count).toBe(1);
  });

  // The email service sends 100 a day. The rest is kept for resets and other messages.
  it('stops sign-ups for the day at 60, says so, and still sends resets', async () => {
    await signUp(app, dana);
    const results = await Promise.allSettled(Array.from({ length: 70 }, () => countSignupToday()));
    expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(60);

    const to = limited();
    const full = await start('new@example.com', to);
    expect(full.status).toBe(503);
    expect(full.body.error).toBe('Too many people signed up today. Please try again tomorrow.');
    expect(Number(full.headers['retry-after'])).toBeGreaterThan(0);
    await noEmail();

    expect((await request(to).post('/api/auth/password/forgot').send({ email: dana.email })).status).toBe(202);
    expect((await nextEmail()).to).toBe(dana.email);
  });

  it('starts again at midnight UTC, when the email service does', async () => {
    const evening = new Date('2026-12-23T23:59:00Z');
    for (let i = 0; i < 60; i += 1) await countSignupToday(evening);
    await expect(countSignupToday(evening)).rejects.toMatchObject({ status: 503, retryAfter: 60 });
    await expect(countSignupToday(new Date('2026-12-24T00:00:00Z'))).resolves.toBeUndefined();
  });

  it('answers ten requests an hour from one place', async () => {
    const to = limited();
    for (let i = 0; i < 10; i += 1) expect((await start(`user${i}@example.com`, to)).status).toBe(202);
    expect((await start('user11@example.com', to)).status).toBe(429);
    expect((await login(to)).status).toBe(401); // logging in still works
  });
});
