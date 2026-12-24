import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import session from 'express-session';
import { createApp } from '../src/app.js';
import { productionParts, signUp } from './helpers.js';
import { clearTestDB, closeTestDB, connectTestDB } from './setup-db.js';

// The app as a host runs it: one address for the pages and the API, behind an HTTPS proxy.
const ORIGIN = 'https://dime.example';
const PAGE = '<!doctype html><title>Test page</title>';
let clientDir;
let app;

beforeAll(async () => {
  clientDir = mkdtempSync(join(tmpdir(), 'dime-client-'));
  mkdirSync(join(clientDir, 'assets'));
  writeFileSync(join(clientDir, 'index.html'), PAGE);
  writeFileSync(join(clientDir, 'robots.txt'), 'User-agent: *');
  writeFileSync(join(clientDir, 'assets', 'index-abc123.js'), 'export default 1;');
  app = createApp({ ...productionParts(), sessionSecret: 'test-secret', production: true, clientOrigin: ORIGIN, clientDir, limits: false });
  await connectTestDB();
});

afterAll(async () => {
  await clearTestDB();
  await closeTestDB();
  rmSync(clientDir, { recursive: true, force: true });
});

const signup = (email, headers = {}) =>
  signUp(app, { name: 'Dana', email, password: 'correct horse battery' }, { headers });

describe('protections a hosted site must have', () => {
  it.each(['sessionStore', 'isLeakedPassword', 'sendEmail', 'botCheck', 'contactEmail'])('refuses to start without %s', (part) => {
    const parts = { ...productionParts(), [part]: undefined };
    expect(() => createApp({ ...parts, sessionSecret: 'test-secret', production: true })).toThrow(part);
  });

  it('refuses a session store that cannot log a user out everywhere', () => {
    const sessionStore = new session.MemoryStore();
    expect(() => createApp({ ...productionParts(), sessionStore, sessionSecret: 'test-secret', production: true })).toThrow('sessionStore');
  });
});

describe('pages', () => {
  it.each(['/', '/budgets', '/budgets?month=2026-12'])('GET %s returns the app, never cached for later', async (path) => {
    const res = await request(app).get(path);
    expect(res.status).toBe(200);
    expect(res.text).toBe(PAGE);
    expect(res.headers['content-type']).toMatch(/html/);
    expect(res.headers['cache-control']).toBe('no-cache');
  });

  it('lets browsers keep built files for a year, because their names change with their content', async () => {
    const res = await request(app).get('/assets/index-abc123.js');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/javascript/);
    expect(res.headers['cache-control']).toBe('public, max-age=31536000, immutable');
  });

  it('serves other real files as themselves', async () => {
    const res = await request(app).get('/robots.txt');
    expect(res.text).toBe('User-agent: *');
    expect(res.headers['cache-control']).toBe('no-cache');
  });

  it('does not reach files outside the build', async () => {
    const res = await request(app).get('/assets/..%2f..%2fpackage.json');
    expect(res.status).toBe(404);
  });

  it('does not show a folder of the server when the build has gone missing', async () => {
    const missing = createApp({ sessionSecret: 'test-secret', clientDir: join(clientDir, 'gone') });
    const res = await request(missing).get('/budgets');
    expect(res.status).toBe(404);
    expect(res.body.error).toBe('Not found: GET /budgets');
  });

  it('answers 404 for a built file that is gone, not the page', async () => {
    const res = await request(app).get('/assets/index-old.js');
    expect(res.status).toBe(404);
    expect(res.body.error).toMatch(/not found/i);
  });

  it.each(['/api/nope', '/API/nope', '/api'])('answers a JSON 404 for %s', async (path) => {
    const res = await request(app).get(path);
    expect(res.status).toBe(404);
    expect(res.body.error).toMatch(/not found/i);
  });

  it('only answers page addresses for reading', async () => {
    expect((await request(app).post('/budgets')).status).toBe(404);
  });

  it('serves no pages when there is no build to serve', async () => {
    const res = await request(createApp({ sessionSecret: 'test-secret' })).get('/budgets');
    expect(res.status).toBe(404);
  });
});

describe('login cookie', () => {
  it('is set, as Secure, when the proxy says the visitor used HTTPS', async () => {
    const res = await signup('https@example.com', { 'X-Forwarded-Proto': 'https' });
    expect(res.status).toBe(201);
    expect(res.headers['set-cookie'][0]).toMatch(/^dd\.sid=.*; HttpOnly; Secure; SameSite=Lax$/);
  });

  it('is not sent over plain HTTP', async () => {
    const res = await signup('http@example.com');
    expect(res.status).toBe(201);
    expect(res.headers['set-cookie']).toBeUndefined();
  });

  it('works without a proxy in development', async () => {
    const dev = createApp({ sessionSecret: 'test-secret' });
    const res = await signUp(dev, { name: 'Dana', email: 'dev@example.com', password: 'correct horse battery' });
    expect(res.headers['set-cookie'][0]).not.toMatch(/Secure/);
  });
});

describe('headers', () => {
  it('only lets the page load files from this site, and stay out of frames', async () => {
    const { headers } = await request(app).get('/');
    const policy = Object.fromEntries(
      headers['content-security-policy'].split(';').map((rule) => {
        const [name, ...values] = rule.trim().split(' ');
        return [name, values.join(' ')];
      }),
    );
    expect(policy).toMatchObject({
      'default-src': "'self'",
      'script-src': "'self' https://challenges.cloudflare.com",
      'frame-src': 'https://challenges.cloudflare.com',
      'style-src': "'self'",
      'connect-src': "'self'",
      'object-src': "'none'",
      'frame-ancestors': "'none'",
      'base-uri': "'none'",
    });
    expect(headers['content-security-policy']).not.toMatch(/unsafe/);
  });

  it('allows no other address at all without the bot check', async () => {
    const { headers } = await request(createApp({ sessionSecret: 'test-secret' })).get('/api/health');
    expect(headers['content-security-policy']).not.toMatch(/https:/);
  });

  it('sets the usual protections and hides Express', async () => {
    const { headers } = await request(app).get('/api/health');
    expect(headers['strict-transport-security']).toMatch(/max-age=\d{8}/);
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['referrer-policy']).toBe('no-referrer');
    expect(headers['x-frame-options']).toBe('DENY');
    expect(headers['x-powered-by']).toBeUndefined();
  });

  it('does not force HTTPS in development', async () => {
    const { headers } = await request(createApp({ sessionSecret: 'test-secret' })).get('/api/health');
    expect(headers['strict-transport-security']).toBeUndefined();
    expect(headers['content-security-policy']).not.toMatch(/upgrade-insecure-requests/);
  });

  it.each(['/api/health', '/api/auth/me', '/api/nope'])('tells browsers and proxies not to store %s', async (path) => {
    const res = await request(app).get(path);
    expect(res.headers['cache-control']).toBe('no-store');
  });
});

describe('changes sent from another site', () => {
  it.each(['https://evil.example', 'http://dime.example', 'null'])('are refused from %s', async (origin) => {
    const res = await signup('origin@example.com', { Origin: origin });
    expect(res.status).toBe(403);
    expect(res.body.error).toBe('This request came from another site');
  });

  it.each(['patch', 'delete'])('are refused for %s too', async (method) => {
    const res = await request(app)[method]('/api/goals/1').set('Origin', 'https://evil.example');
    expect(res.status).toBe(403);
  });

  it('are accepted from this site', async () => {
    const res = await signup('same@example.com', { Origin: ORIGIN });
    expect(res.status).toBe(201);
  });

  it('leaves reading alone', async () => {
    const res = await request(app).get('/api/health').set('Origin', 'https://evil.example');
    expect(res.status).toBe(200);
  });
});
