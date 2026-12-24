import { describe, it, expect, beforeAll, beforeEach, afterEach, afterAll } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import User from '../src/models/User.js';
import { connectTestDB, clearTestDB, closeTestDB } from './setup-db.js';
import { testApp, signedInAgent } from './helpers.js';

// US-10 Settings: PATCH /api/auth/me (name, theme) and POST /api/auth/me/password.

const app = testApp();
let agent;
let user;

beforeAll(connectTestDB);
beforeEach(async () => {
  ({ agent, user } = await signedInAgent(app, { password: 'correct horse battery' }));
});
afterEach(clearTestDB);
afterAll(closeTestDB);

describe('PATCH /api/auth/me', () => {
  it('a new account has no saved theme yet', async () => {
    const res = await agent.get('/api/auth/me');

    expect(res.body.user).toMatchObject({ name: 'Test User', theme: null });
  });

  it('US-10 AC1: saves the theme on the account', async () => {
    const res = await agent.patch('/api/auth/me').send({ theme: 'dracula' });

    expect(res.status).toBe(200);
    expect(res.body.user.theme).toBe('dracula');
    expect((await User.findById(user.id)).theme).toBe('dracula');
  });

  it('US-10 AC2: the saved theme comes back when logging in from another browser', async () => {
    await agent.patch('/api/auth/me').send({ theme: 'monokai' });
    const otherBrowser = request.agent(app);

    const res = await otherBrowser.post('/api/auth/login').send({ email: user.email, password: 'correct horse battery' });

    expect(res.body.user.theme).toBe('monokai');
  });

  it('US-10 AC3: only themes from the theme list are accepted', async () => {
    for (const theme of ['neon', '', 'DRACULA', 42, { $ne: null }]) {
      const res = await agent.patch('/api/auth/me').send({ theme });

      expect(res.status, JSON.stringify(theme)).toBe(400);
      expect(res.body.error).toMatch(/theme/);
    }
    expect((await User.findById(user.id)).theme).toBeUndefined();
  });

  it('the server theme list matches the themes the client offers', async () => {
    const { THEMES } = await import('../src/models/User.js');
    const clientFile = new URL('../../client/src/lib/themes.js', import.meta.url).href;
    const { THEMES: clientThemes } = await import(/* @vite-ignore */ clientFile);

    expect(clientThemes.map((t) => t.id)).toEqual(THEMES);
  });

  it('a new account starts the guide, and the stage it reached is kept on the account', async () => {
    expect((await agent.get('/api/auth/me')).body.user.onboarding).toBe('look');

    const res = await agent.patch('/api/auth/me').send({ onboarding: 'tour' });

    expect(res.status).toBe(200);
    expect(res.body.user.onboarding).toBe('tour');
    expect((await agent.get('/api/auth/me')).body.user.onboarding).toBe('tour');
  });

  it('an account from before the guide counts as done and still works', async () => {
    await User.updateOne({ _id: user.id }, { $unset: { onboarding: 1 } });

    expect((await agent.get('/api/auth/me')).body.user.onboarding).toBe('done');
    expect((await agent.patch('/api/auth/me').send({ name: 'Dana' })).body.user).toMatchObject({ name: 'Dana', onboarding: 'done' });
  });

  it('only stages of the guide are accepted', async () => {
    for (const onboarding of ['', 'LOOK', 'finished', null, 3, { $ne: null }]) {
      const res = await agent.patch('/api/auth/me').send({ onboarding });

      expect(res.status, JSON.stringify(onboarding)).toBe(400);
      expect(res.body.error).toMatch(/onboarding/);
    }
  });

  it('the server stages match the ones the client uses', async () => {
    const { ONBOARDING_STAGES } = await import('../src/models/User.js');
    const clientFile = new URL('../../client/src/lib/onboarding.js', import.meta.url).href;
    const { ONBOARDING_STAGES: clientStages } = await import(/* @vite-ignore */ clientFile);

    expect(clientStages).toEqual(ONBOARDING_STAGES);
  });

  it('updates the name with the same rules as sign-up, trimmed', async () => {
    const res = await agent.patch('/api/auth/me').send({ name: '  Dana  ' });

    expect(res.status).toBe(200);
    expect(res.body.user.name).toBe('Dana');
  });

  it('rejects a blank or too-long name', async () => {
    for (const name of ['', '   ', 'x'.repeat(51)]) {
      const res = await agent.patch('/api/auth/me').send({ name });

      expect(res.status).toBe(400);
      expect(res.body.error).toMatch(/name/);
    }
  });

  it('never changes the email or password, even if sent', async () => {
    const before = await User.findById(user.id);

    const res = await agent.patch('/api/auth/me').send({ name: 'Dana', email: 'evil@example.com', passwordHash: 'x' });

    const after = await User.findById(user.id);
    expect(res.status).toBe(200);
    expect(after.email).toBe(before.email);
    expect(after.passwordHash).toBe(before.passwordHash);
    expect(res.body.user).not.toHaveProperty('passwordHash');
  });

  it('needs at least one field to change', async () => {
    const res = await agent.patch('/api/auth/me').send({});

    expect(res.status).toBe(400);
  });

  it("only changes the logged-in user's account", async () => {
    const other = await signedInAgent(app);

    await agent.patch('/api/auth/me').send({ name: 'Dana', theme: 'dracula' });

    const otherUser = await User.findById(other.user.id);
    expect(otherUser.name).toBe('Test User');
    expect(otherUser.theme).toBeUndefined();
  });

  it('returns 401 when logged out', async () => {
    const res = await request(app).patch('/api/auth/me').send({ theme: 'dracula' });

    expect(res.status).toBe(401);
  });
});

describe('POST /api/auth/me/password', () => {
  const change = (body, as = agent) => as.post('/api/auth/me/password').send(body);

  it('changes the password: the old one stops working and the new one works', async () => {
    const res = await change({ currentPassword: 'correct horse battery', newPassword: 'battery staple correct' });

    expect(res.status).toBe(204);
    const oldLogin = await request(app).post('/api/auth/login').send({ email: user.email, password: 'correct horse battery' });
    const newLogin = await request(app).post('/api/auth/login').send({ email: user.email, password: 'battery staple correct' });
    expect(oldLogin.status).toBe(401);
    expect(newLogin.status).toBe(200);
  });

  it('stores only a bcrypt hash of the new password', async () => {
    await change({ currentPassword: 'correct horse battery', newPassword: 'battery staple correct' });

    const saved = await User.findById(user.id);
    expect(saved.passwordHash).not.toContain('battery staple correct');
    expect(await bcrypt.compare('battery staple correct', saved.passwordHash)).toBe(true);
  });

  it('keeps the user logged in after the change', async () => {
    await change({ currentPassword: 'correct horse battery', newPassword: 'battery staple correct' });

    expect((await agent.get('/api/auth/me')).status).toBe(200);
  });

  it('a wrong current password is a 400 (not 401, which would log the user out) and changes nothing', async () => {
    const res = await change({ currentPassword: 'wrong password', newPassword: 'battery staple correct' });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Current password is incorrect');
    const login = await request(app).post('/api/auth/login').send({ email: user.email, password: 'correct horse battery' });
    expect(login.status).toBe(200);
  });

  it('applies the sign-up rules to the new password', async () => {
    for (const newPassword of ['x'.repeat(14), 'x'.repeat(73), 42, undefined]) {
      const res = await change({ currentPassword: 'correct horse battery', newPassword });

      expect(res.status).toBe(400);
      expect(res.body.error).toMatch(/password must be 15 to 72 characters/);
    }
  });

  it('a missing or non-text current password is rejected', async () => {
    for (const currentPassword of [undefined, '', { $ne: null }]) {
      const res = await change({ currentPassword, newPassword: 'battery staple correct' });

      expect(res.status).toBe(400);
    }
  });

  it('returns 401 when logged out', async () => {
    const res = await change({ currentPassword: 'correct horse battery', newPassword: 'battery staple correct' }, request(app));

    expect(res.status).toBe(401);
  });
});
