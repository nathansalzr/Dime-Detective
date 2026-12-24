import { randomBytes } from 'node:crypto';
import mongoose from 'mongoose';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import LoginAttempt from '../src/models/LoginAttempt.js';
import User from '../src/models/User.js';
import { checkUsers, encryptUsers } from '../src/services/encryptUsers.js';
import { useKeys } from '../src/services/fieldCrypto.js';
import { testApp } from './helpers.js';
import { clearTestDB, closeTestDB, connectTestDB } from './setup-db.js';

const app = testApp();
const dana = { name: 'Dana Detective', email: 'dana@example.com', password: 'correct horse battery' };
const signup = (body = dana) => request(app).post('/api/auth/signup').send(body);
const login = (email = dana.email) => request(app).post('/api/auth/login').send({ email, password: dana.password });
const users = () => mongoose.connection.collection('users');
const everything = async () => JSON.stringify(await users().find().toArray());

beforeAll(async () => {
  await connectTestDB();
  await User.init();
});
afterEach(clearTestDB);
afterAll(closeTestDB);

describe('a saved account', () => {
  it('shows no name or email in the database', async () => {
    const res = await signup();
    expect(res.body.user).toMatchObject({ name: dana.name, email: dana.email });
    expect(await everything()).not.toMatch(/dana|detective|example\.com/i);
  });

  it('still shows neither after a new name is saved', async () => {
    const agent = request.agent(app);
    await agent.post('/api/auth/signup').send(dana);
    const res = await agent.patch('/api/auth/me').send({ name: 'Sam Sleuth' });
    expect(res.body.user.name).toBe('Sam Sleuth');
    expect((await agent.get('/api/auth/me')).body.user.name).toBe('Sam Sleuth');
    expect(await everything()).not.toMatch(/sam|sleuth/i);
  });

  it('is found by its email in capitals', async () => {
    await signup();
    expect((await login('DANA@Example.com')).status).toBe(200);
  });

  it('is made once when two sign-ups arrive together', async () => {
    const answers = await Promise.all([signup(), signup({ ...dana, email: 'Dana@example.com' })]);
    expect(answers.map((res) => res.status).sort()).toEqual([201, 409]);
    expect(await User.countDocuments()).toBe(1);
  });

  it('leaves no email behind in the count of wrong passwords that a plain hash would give away', async () => {
    await request(testApp({ limits: true })).post('/api/auth/login').send({ email: dana.email, password: 'wrong' });
    const { createHash } = await import('node:crypto');
    const plain = createHash('sha256').update(`login:${dana.email}`).digest('hex');
    expect(await LoginAttempt.countDocuments()).toBe(1);
    expect(await LoginAttempt.findById(plain)).toBeNull();
  });
});

describe('accounts from before encryption', () => {
  const old = (n) => ({ name: `Old Name ${n}`, email: `old${n}@example.com`, passwordHash: 'hash', theme: 'dracula', createdAt: new Date(0) });

  // The state an old database is in: the old index, and not the new one.
  beforeEach(async () => {
    await users().dropIndexes();
    await users().createIndex({ email: 1 }, { unique: true });
    await users().insertMany([old(1), old(2), old(3)]);
  });
  afterEach(async () => {
    await users().deleteMany({});
    await users().dropIndexes();
    await User.createIndexes();
  });

  it('only counts them unless told to change them', async () => {
    const before = await everything();
    expect(await encryptUsers()).toEqual({ found: 3, converted: 0 });
    expect(await everything()).toBe(before);
  });

  it('are encrypted, keep everything else, and changing them again does nothing', async () => {
    expect(await encryptUsers({ apply: true })).toEqual({ found: 3, converted: 3 });

    const after = await everything();
    expect(after).not.toMatch(/old|example\.com/i);
    const user = await User.findByEmail('OLD2@example.com');
    expect(user).toMatchObject({ name: 'Old Name 2', email: 'old2@example.com', passwordHash: 'hash', theme: 'dracula' });
    expect(user.createdAt).toEqual(new Date(0));

    expect(await encryptUsers({ apply: true })).toEqual({ found: 0, converted: 0 });
    expect(await everything()).toBe(after);
  });

  it('can be finished when an earlier run stopped halfway', async () => {
    await encryptUsers({ apply: true });
    await users().insertOne(old(4));
    expect(await encryptUsers({ apply: true })).toEqual({ found: 1, converted: 1 });
    await expect(checkUsers()).resolves.toBeUndefined();
  });

  it('are left alone when others were already encrypted with different keys', async () => {
    await encryptUsers({ apply: true });
    await users().insertOne(old(4));
    const before = await everything();
    useKeys({ fieldKey: randomBytes(32), lookupKey: randomBytes(32) });
    for (const apply of [false, true]) await expect(encryptUsers({ apply })).rejects.toThrow('FIELD_KEY and LOOKUP_KEY');
    expect(await everything()).toBe(before);
  });

  it.each([
    ['no name', { name: undefined }],
    ['an empty email', { email: null }],
    ['the same email as another one, in capitals', { email: 'OLD1@example.com' }],
  ])('are all left alone when one has %s, and only its id is reported', async (_what, wrong) => {
    const { name, email, ...rest } = { ...old(4), ...wrong };
    const { insertedId } = await users().insertOne({ ...rest, ...(name && { name }), email });
    const before = await everything();
    for (const apply of [false, true]) {
      const err = await encryptUsers({ apply }).catch((e) => e);
      expect(err.message).toContain(String(insertedId));
      expect(err.message).not.toMatch(/old1|old name/i);
    }
    expect(await everything()).toBe(before);
    expect((await users().indexes()).map((index) => index.name)).toContain('email_1');
  });

  it('keep the newer name when an old copy of the app wrote one after the conversion', async () => {
    await encryptUsers({ apply: true });
    const user = await User.findByEmail('old1@example.com');
    await users().updateOne({ _id: user._id }, { $set: { name: 'Newer Name' } });

    await expect(checkUsers()).rejects.toThrow('encrypt-users');
    expect(await encryptUsers({ apply: true })).toEqual({ found: 1, converted: 1 });
    expect((await User.findByEmail('old1@example.com')).name).toBe('Newer Name');
    expect(await everything()).not.toContain('Newer');
  });

  it('let two new people sign up afterwards, and still allow one account per email', async () => {
    await encryptUsers({ apply: true });
    expect((await signup()).status).toBe(201);
    expect((await signup({ ...dana, email: 'sam@example.com' })).status).toBe(201);
    expect((await signup({ ...dana, email: 'old1@example.com' })).status).toBe(409);
  });

  it('stop the server from starting until they are encrypted', async () => {
    await expect(checkUsers()).rejects.toThrow('encrypt-users');
    await encryptUsers({ apply: true });
    await expect(checkUsers()).resolves.toBeUndefined();
  });

  it('also stop it when only their old index is left, which would block sign-ups', async () => {
    await users().deleteMany({});
    await expect(checkUsers()).rejects.toThrow('encrypt-users');
    await encryptUsers({ apply: true });
    await expect(checkUsers()).resolves.toBeUndefined();
  });
});

describe('checkUsers', () => {
  it('makes sure one email can only have one account', async () => {
    await users().dropIndexes();
    await checkUsers();
    expect((await users().indexes()).find((index) => index.name === 'emailLookup_1').unique).toBe(true);
  });

  it('starts anyway when one record is damaged, and logs only its id', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await signup();
    await signup({ ...dana, email: 'sam@example.com' });
    const sam = await User.findByEmail('sam@example.com');
    await users().updateOne({ _id: sam._id }, { $set: { nameEncrypted: 'v1.damaged' } });
    await expect(checkUsers()).resolves.toBeUndefined();
    expect(warn.mock.calls.flat().join()).toContain(sam.id);
    warn.mockRestore();
  });

  it('accepts an empty database', async () => {
    await expect(checkUsers()).resolves.toBeUndefined();
  });

  it('stops the server when a key is not the one the accounts were saved with', async () => {
    const right = { fieldKey: randomBytes(32), lookupKey: randomBytes(32) };
    useKeys(right);
    await signup();
    await expect(checkUsers()).resolves.toBeUndefined();

    for (const wrong of ['fieldKey', 'lookupKey']) {
      useKeys({ ...right, [wrong]: randomBytes(32) });
      await expect(checkUsers()).rejects.toThrow('FIELD_KEY and LOOKUP_KEY');
    }
  });
});
