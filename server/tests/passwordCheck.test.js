import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import User from '../src/models/User.js';
import { isLeakedPassword } from '../src/services/passwordCheck.js';
import { signedInAgent, testApp } from './helpers.js';
import { clearTestDB, closeTestDB, connectTestDB } from './setup-db.js';

// SHA-1 of "password": 5BAA6 1E4C9B93F3F0682250B6CF8331B7EE68FD8
const REST = '1E4C9B93F3F0682250B6CF8331B7EE68FD8';
const answers = (body, status = 200) => vi.fn(async () => new Response(body, { status }));

describe('isLeakedPassword', () => {
  it('finds a leaked password, and sends only five characters of its hash', async () => {
    const fetch = answers(`0018A45C4D1DEF81644B54AB7F969B88D65:3\r\n${REST}:9545824\r\n`);

    expect(await isLeakedPassword('password', { fetch })).toBe(true);

    const [url, options] = fetch.mock.calls[0];
    expect(url).toBe('https://api.pwnedpasswords.com/range/5BAA6');
    expect(JSON.stringify(options)).not.toMatch(/1E4C9|"password"/i);
  });

  it('accepts a password that is not on the list', async () => {
    expect(await isLeakedPassword('password', { fetch: answers('0018A45C4D1DEF81644B54AB7F969B88D65:3') })).toBe(false);
  });

  it('ignores the made-up entries the service mixes in, which have a count of 0', async () => {
    expect(await isLeakedPassword('password', { fetch: answers(`${REST}:0`) })).toBe(false);
  });

  it.each([
    ['is unreachable', async () => { throw new TypeError('fetch failed'); }],
    ['answers with an error', answers('Busy', 503)],
    ['takes too long', (url, { signal }) => new Promise((resolve, reject) => { signal.onabort = () => reject(signal.reason); })],
  ])('accepts the password when the service %s', async (_name, fetch) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await isLeakedPassword('password', { fetch, timeoutMs: 20 })).toBe(false);
    expect(warn).toHaveBeenCalledOnce();
    expect(JSON.stringify(warn.mock.calls)).not.toMatch(/5BAA6|"password"/i);
    warn.mockRestore();
  });
});

describe('new passwords', () => {
  const LEAKED = 'leaked long password';
  const app = testApp({ isLeakedPassword: async (password) => password === LEAKED });
  const message = 'This password has appeared in a data leak. Choose a different one.';

  beforeAll(connectTestDB);
  afterEach(clearTestDB);
  afterAll(closeTestDB);

  it('refuses a leaked one at sign-up', async () => {
    const res = await request(app).post('/api/auth/signup').send({ name: 'Dana', email: 'dana@example.com', password: LEAKED });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe(message);
    expect(await User.countDocuments()).toBe(0);
  });

  it('refuses a leaked one in Settings', async () => {
    const { agent } = await signedInAgent(app, { password: 'correct horse battery' });
    const res = await agent.post('/api/auth/me/password').send({ currentPassword: 'correct horse battery', newPassword: LEAKED });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe(message);
  });

  it('is only checked in Settings once the current password is right', async () => {
    const isLeaked = vi.fn(async () => false);
    const { agent } = await signedInAgent(testApp({ isLeakedPassword: isLeaked }), { password: 'correct horse battery' });
    isLeaked.mockClear();
    await agent.post('/api/auth/me/password').send({ currentPassword: 'not my password', newPassword: 'battery staple correct' });
    expect(isLeaked).not.toHaveBeenCalled();
  });

  it('accepts exactly 15 characters', async () => {
    const res = await request(app).post('/api/auth/signup').send({ name: 'Dana', email: 'dana@example.com', password: 'fifteen letters' });
    expect(res.status).toBe(201);
  });
});
