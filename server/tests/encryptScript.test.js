import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { afterAll, beforeAll, expect, it } from 'vitest';

// The real script and the real server.js, each as its own process.
const file = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));
let mongod;
let users;
let env;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  const uri = mongod.getUri('dime');
  users = (await mongoose.createConnection(uri).asPromise()).collection('users');
  await users.createIndex({ email: 1 }, { unique: true });
  await users.insertOne({ name: 'Old Name', email: 'old@example.com', passwordHash: 'hash' });
  const { PATH, SystemRoot } = process.env;
  env = { PATH, SystemRoot, PORT: '5397', MONGODB_URI: uri, SESSION_SECRET: 's', FIELD_KEY: 'a1'.repeat(32), LOOKUP_KEY: 'b2'.repeat(32) };
});
afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});

// Resolves when the process ends, or says it is listening.
function run(path, args = [], extra = {}) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [file(path), ...args], { env: { ...env, ...extra } });
    let output = '';
    const read = (data) => {
      output += data;
      if (output.includes('listening')) child.kill();
    };
    child.stdout.on('data', read);
    child.stderr.on('data', read);
    child.on('close', (code) => resolve({ code, output }));
  });
}

it('asks first, converts once, and only then lets the server start', async () => {
  const refused = await run('src/server.js');
  expect(refused.code).toBe(1);
  expect(refused.output).toContain('encrypt-users');
  // refusing must not leave anything behind that gets in the way of older copies of the app
  expect((await users.indexes()).map((index) => index.name)).toEqual(['_id_', 'email_1']);
  expect(await users.conn.db.listCollections().toArray()).toHaveLength(1);

  const asked = await run('scripts/encrypt-users.js');
  expect(asked.code).toBe(0);
  expect(asked.output).toContain('Nothing was changed');
  expect(asked.output).toContain('Stop every running copy');
  expect(asked.output).toContain('shares this database');
  expect((await users.findOne()).email).toBe('old@example.com');

  const applied = await run('scripts/encrypt-users.js', ['--apply']);
  expect(applied.output).toContain('Encrypted: 1');
  expect(JSON.stringify(await users.findOne())).not.toMatch(/old/i);

  expect((await run('src/server.js')).output).toContain('listening');
  expect((await run('src/server.js', [], { FIELD_KEY: 'c3'.repeat(32) })).output).toContain('FIELD_KEY and LOOKUP_KEY');
}, 30_000);
