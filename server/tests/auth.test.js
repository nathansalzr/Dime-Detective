import { describe, it, expect, beforeAll, afterEach, afterAll } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import User from '../src/models/User.js';
import { connectTestDB, clearTestDB, closeTestDB } from './setup-db.js';
import { testApp } from './helpers.js';

const app = testApp();

beforeAll(async () => {
  await connectTestDB();
  await User.init(); // wait for the unique email index before testing duplicates
});
afterEach(clearTestDB);
afterAll(closeTestDB);

const dana = { name: 'Dana', email: 'dana@example.com', password: 'correct horse battery' };
const signup = (body, agent = request(app)) => agent.post('/api/auth/signup').send(body);
const login = (body, agent = request(app)) => agent.post('/api/auth/login').send(body);
const sessionCookie = (res) => res.headers['set-cookie']?.find((c) => c.startsWith('dd.sid='));

describe('POST /api/auth/signup', () => {
  it('creates the account, logs in, and never returns the password (US-3 AC1)', async () => {
    const agent = request.agent(app);
    const res = await signup(dana, agent);

    expect(res.status).toBe(201);
    expect(res.body).toEqual({ user: { id: expect.any(String), name: 'Dana', email: 'dana@example.com', theme: null } });
    expect(sessionCookie(res)).toMatch(/HttpOnly/i);

    const me = await agent.get('/api/auth/me');
    expect(me.body.user.email).toBe('dana@example.com');
  });

  it('stores a bcrypt hash, not the password (US-3 AC1)', async () => {
    await signup(dana);

    const saved = await User.findOne({ email: 'dana@example.com' });
    expect(saved.passwordHash).not.toBe(dana.password);
    expect(saved.passwordHash).toMatch(/^\$2[aby]\$12\$/);
    expect(await bcrypt.compare(dana.password, saved.passwordHash)).toBe(true);
  });

  // The format check used to take 9 seconds on this, and every other request waited.
  it('rejects a huge email without freezing the server', async () => {
    const email = `a@${'.'.repeat(99_000)}@`;
    expect((await signup({ ...dana, email })).status).toBe(400);
    expect((await login({ email, password: dana.password })).status).toBe(401);
  });

  it('stores the email trimmed and lowercase', async () => {
    const res = await signup({ ...dana, email: '  Dana@Example.COM ' });

    expect(res.body.user.email).toBe('dana@example.com');
  });

  it('returns 409 for an email that already has an account, ignoring case', async () => {
    await signup(dana);
    const res = await signup({ ...dana, email: 'DANA@example.com' });

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: 'An account with this email already exists' });
    expect(await User.countDocuments()).toBe(1);
  });

  it.each([
    [{ name: '  ' }, 'name is required (max 50 characters)'],
    [{ name: 'x'.repeat(51) }, 'name is required (max 50 characters)'],
    [{ email: 'not-an-email' }, 'email must be a valid email address'],
    [{ email: { $gt: '' } }, 'email must be a valid email address'],
    [{ password: 'x'.repeat(14) }, 'password must be 15 to 72 characters'],
    [{ password: 'x'.repeat(73) }, 'password must be 15 to 72 characters'],
    [{ password: 123456789012345 }, 'password must be 15 to 72 characters'],
  ])('rejects %j', async (overrides, message) => {
    const res = await signup({ ...dana, ...overrides });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: message });
    expect(await User.countDocuments()).toBe(0);
  });
});

describe('POST /api/auth/login', () => {
  it('logs in with the right email and password (US-3 AC2)', async () => {
    await signup(dana);
    const agent = request.agent(app);
    const res = await login({ email: 'DANA@example.com', password: dana.password }, agent);

    expect(res.status).toBe(200);
    expect(res.body.user).toEqual({ id: expect.any(String), name: 'Dana', email: 'dana@example.com', theme: null });
    expect((await agent.get('/api/auth/me')).status).toBe(200);
  });

  it.each([
    ['wrong password', { email: 'dana@example.com', password: 'wrong password' }],
    ['unknown email', { email: 'nobody@example.com', password: dana.password }],
    ['missing fields', {}],
    ['non-string password', { email: 'dana@example.com', password: { $ne: null } }],
  ])('returns the same 401 for a %s (US-3 AC2)', async (_name, body) => {
    await signup(dana);
    const res = await login(body);

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: 'Invalid email or password' });
    expect(sessionCookie(res)).toBeUndefined();
  });

  it('issues a new session id at login (session fixation)', async () => {
    await signup(dana);
    const agent = request.agent(app);
    const first = await login({ email: dana.email, password: dana.password }, agent);
    const second = await login({ email: dana.email, password: dana.password }, agent);

    expect(sessionCookie(first)).toBeDefined();
    expect(sessionCookie(second).split(';')[0]).not.toBe(sessionCookie(first).split(';')[0]);
  });

  it('fails closed when the stored hash is unreadable', async () => {
    await signup(dana);
    await User.updateOne({ email: dana.email }, { passwordHash: 'corrupted' });

    const res = await login({ email: dana.email, password: dana.password });
    expect(res.status).toBe(401);
  });
});

describe('POST /api/auth/logout', () => {
  it('ends the session (US-3 AC3)', async () => {
    const agent = request.agent(app);
    await signup(dana, agent);

    const res = await agent.post('/api/auth/logout');
    expect(res.status).toBe(204);
    expect((await agent.get('/api/auth/me')).status).toBe(401);
    expect((await agent.get('/api/transactions')).status).toBe(401);
  });

  it('returns 204 even when already logged out', async () => {
    expect((await request(app).post('/api/auth/logout')).status).toBe(204);
  });
});

describe('GET /api/auth/me', () => {
  it('returns 401 when not logged in (US-3 AC4)', async () => {
    const res = await request(app).get('/api/auth/me');

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: 'Not logged in' });
  });

  it('returns 401 if the account no longer exists', async () => {
    const agent = request.agent(app);
    await signup(dana, agent);
    await User.deleteMany({});

    expect((await agent.get('/api/auth/me')).status).toBe(401);
  });
});
