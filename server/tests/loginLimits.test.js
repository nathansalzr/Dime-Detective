import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import LoginAttempt from '../src/models/LoginAttempt.js';
import { createApp } from '../src/app.js';
import { countAttempt } from '../src/services/loginAttempts.js';
import { productionParts, signedInAgent, testApp } from './helpers.js';
import { clearTestDB, closeTestDB, connectTestDB } from './setup-db.js';

const PASSWORD = 'correct horse battery';
const limitedApp = (options) => testApp({ limits: true, ...options });
const login = (app, email, password, headers = {}) => request(app).post('/api/auth/login').set(headers).send({ email, password });
const statuses = (responses) => responses.map((res) => res.status);

async function tryTimes(times, attempt) {
  const responses = [];
  for (let i = 0; i < times; i += 1) responses.push(await attempt(i));
  return responses;
}

// As if the wait were over, without waiting.
const waitIsOver = () => LoginAttempt.updateMany({}, { waitUntil: new Date(0) });
const secondsLeft = (res) => Number(res.headers['retry-after']);

beforeAll(connectTestDB);
afterEach(clearTestDB);
afterAll(closeTestDB);

describe('wrong passwords for one account', () => {
  it('makes the sixth try wait, even with the right password', async () => {
    const app = limitedApp();
    const { user } = await signedInAgent(app, { password: PASSWORD });

    const wrong = await tryTimes(5, () => login(app, user.email, 'not my password'));
    const sixth = await login(app, user.email, PASSWORD);

    expect(statuses(wrong)).toEqual([401, 401, 401, 401, 401]);
    expect(sixth.status).toBe(429);
    expect(sixth.body.error).toBe('Too many attempts. Try again in 30 seconds.');
    expect(secondsLeft(sixth)).toBeGreaterThan(25);
    expect(secondsLeft(sixth)).toBeLessThanOrEqual(30);
  });

  it('accepts the right password after the wait, and starts counting from zero again', async () => {
    const app = limitedApp();
    const { user } = await signedInAgent(app, { password: PASSWORD });
    await tryTimes(5, () => login(app, user.email, 'not my password'));
    await waitIsOver();

    expect((await login(app, user.email, PASSWORD)).status).toBe(200);
    expect(await LoginAttempt.countDocuments()).toBe(0);
  });

  it('doubles the wait each time, up to 15 minutes', async () => {
    // counted directly, because every login takes a while on purpose (bcrypt)
    await tryTimes(5, () => countAttempt('dana'));
    const waits = [];
    for (let i = 0; i < 7; i += 1) {
      waits.push(await countAttempt('dana').then(() => 0, (err) => err.retryAfter));
      await waitIsOver();
      await countAttempt('dana');
    }
    const expected = [30, 60, 120, 240, 480, 900, 900];
    waits.forEach((seconds, i) => {
      expect(seconds).toBeGreaterThan(expected[i] - 10);
      expect(seconds).toBeLessThanOrEqual(expected[i]);
    });
  });

  it('answers the same for an email that has no account, however it is written', async () => {
    const app = limitedApp();
    const responses = await tryTimes(6, (i) => login(app, i % 2 ? 'NOBODY@example.com ' : 'nobody@example.com', 'not my password'));

    expect(statuses(responses)).toEqual([401, 401, 401, 401, 401, 429]);
    expect(responses[5].body.error).toBe('Too many attempts. Try again in 30 seconds.');
  });

  it('counts guesses that arrive together', async () => {
    const app = limitedApp();
    const responses = await Promise.all(Array.from({ length: 12 }, () => login(app, 'dana@example.com', 'not my password')));

    expect(statuses(responses).filter((status) => status === 401)).toHaveLength(5);
    expect(statuses(responses).filter((status) => status === 429)).toHaveLength(7);
  });

  it('never makes one of the first four tries wait, even when they arrive together', async () => {
    const keys = Array.from({ length: 60 }, (_, i) => `key-${i}`);
    const results = await Promise.allSettled(keys.flatMap((key) => [1, 2, 3, 4].map(() => countAttempt(key))));
    expect(results.filter((result) => result.status === 'rejected')).toEqual([]);
  });

  it('is on unless a test turns it off', async () => {
    const app = createApp({ sessionSecret: 'test-secret' });
    const responses = await tryTimes(6, () => login(app, 'dana@example.com', 'not my password'));
    expect(responses[5].status).toBe(429);
  });

  it('does not slow down other accounts', async () => {
    const app = limitedApp();
    const { user } = await signedInAgent(app, { password: PASSWORD });
    await tryTimes(6, () => login(app, 'someone-else@example.com', 'not my password'));

    expect((await login(app, user.email, PASSWORD)).status).toBe(200);
  });

  it('stores no email, and is deleted by the database after a day', async () => {
    await login(limitedApp(), 'dana@example.com', 'not my password');

    const saved = await LoginAttempt.findOne().lean();
    expect(JSON.stringify(saved)).not.toContain('dana');
    expect(saved.expiresAt - Date.now()).toBeGreaterThan(23 * 60 * 60 * 1000);
    expect(LoginAttempt.schema.indexes()).toContainEqual([{ expiresAt: 1 }, expect.objectContaining({ expireAfterSeconds: 0 })]);
  });

  it('also limits guesses of the current password in Settings', async () => {
    const { agent } = await signedInAgent(limitedApp(), { password: PASSWORD });
    const change = (currentPassword) =>
      agent.post('/api/auth/me/password').send({ currentPassword, newPassword: 'battery staple correct' });

    expect(statuses(await tryTimes(5, () => change('not my password')))).toEqual([400, 400, 400, 400, 400]);
    expect((await change(PASSWORD)).status).toBe(429);
  });
});

describe('attempts from one address', () => {
  const from = (ip) => ({ 'X-Real-IP': ip, 'X-Forwarded-Proto': 'https' });
  // Empty sign-ups count like logins but are refused at once, so these tests stay fast.
  const attempt = (app, ip) => request(app).post('/api/auth/signup').set(from(ip)).send({});
  const twenty = (app, ip) => tryTimes(20, (i) => attempt(app, typeof ip === 'function' ? ip(i) : ip));

  it('stops the 21st login or sign-up in 15 minutes, whichever account it is for', async () => {
    const app = limitedApp({ production: true, ...productionParts() });
    expect(new Set(statuses(await twenty(app, '203.0.113.7')))).toEqual(new Set([400]));

    const next = await login(app, 'dana@example.com', PASSWORD, from('203.0.113.7'));
    expect(next.status).toBe(429);
    expect(next.body.error).toBe('Too many attempts. Try again in 15 minutes.');
    expect(secondsLeft(next)).toBeGreaterThan(890);
    expect((await attempt(app, '203.0.113.7')).status).toBe(429);
  });

  it('does not affect other addresses or other requests', async () => {
    const app = limitedApp({ production: true, ...productionParts() });
    await twenty(app, '203.0.113.7');

    expect((await login(app, 'dana@example.com', PASSWORD, from('203.0.113.8'))).status).toBe(401);
    expect((await request(app).get('/api/health').set(from('203.0.113.7'))).status).toBe(200);
  });

  it('treats one home IPv6 network as one address', async () => {
    const app = limitedApp({ production: true, ...productionParts() });
    await twenty(app, (i) => `2001:db8:1:1::${i + 1}`);
    expect((await attempt(app, '2001:db8:1:1::99')).status).toBe(429);
  });

  it('ignores the header in development, where no proxy sets it', async () => {
    const app = limitedApp();
    await twenty(app, (i) => `203.0.113.${i + 1}`);
    expect((await attempt(app, '203.0.113.99')).status).toBe(429);
  });

  it('falls back to the connection when the header is not an address, and says so once', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const app = limitedApp({ production: true, ...productionParts() });
    await twenty(app, (i) => `made-up-${i}`);
    expect((await attempt(app, 'made-up')).status).toBe(429);
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });
});
