import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { HttpError } from '../src/middleware/errors.js';
import EmailCount from '../src/models/EmailCount.js';
import User from '../src/models/User.js';
import { jobsDone } from '../src/services/background.js';
import { createBotCheck } from '../src/services/botCheck.js';
import { testApp } from './helpers.js';
import { clearTestDB, closeTestDB, connectTestDB } from './setup-db.js';

const answers = (body, status = 200) => vi.fn(async () => new Response(JSON.stringify(body), { status }));
const failed = (...codes) => ({ success: false, 'error-codes': codes });

describe('createBotCheck', () => {
  let logged;
  beforeEach(() => {
    logged = vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => logged.mockRestore());

  const check = (token, fetch, timeoutMs) => createBotCheck({ siteKey: 'site', secretKey: 'the-secret', fetch, timeoutMs }).verify(token);

  it('asks Cloudflare about the token, and lets a person through', async () => {
    const fetch = answers({ success: true });
    await expect(check('a-token', fetch)).resolves.toBeUndefined();

    const [url, options] = fetch.mock.calls[0];
    expect(url).toBe('https://challenges.cloudflare.com/turnstile/v0/siteverify');
    expect(options.method).toBe('POST');
    expect(JSON.parse(options.body)).toEqual({ secret: 'the-secret', response: 'a-token' });
  });

  it.each(['invalid-input-response', 'timeout-or-duplicate'])('refuses a token that is %s', async (code) => {
    await expect(check('a-token', answers(failed(code)))).rejects.toMatchObject({ status: 400 });
    expect(logged).not.toHaveBeenCalled();
  });

  it.each([undefined, '', { $ne: null }, 'x'.repeat(2049)])('refuses %j without asking Cloudflare', async (token) => {
    const fetch = answers({ success: true });
    await expect(check(token, fetch)).rejects.toMatchObject({ status: 400 });
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([
    ['is unreachable', async () => { throw new TypeError('fetch failed'); }],
    ['answers with something else', async () => new Response('<html>', { status: 502 })],
    ['answers with null', answers(null)],
    ['refuses our key', answers(failed('invalid-input-secret'), 400)],
    ['takes too long', (url, { signal }) => new Promise((resolve, reject) => { signal.onabort = () => reject(signal.reason); })],
  ])('lets nobody through when Cloudflare %s, and logs why without secrets', async (_name, fetch) => {
    await expect(check('a-token', fetch, 20)).rejects.toMatchObject({ status: 503 });
    expect(logged).toHaveBeenCalledOnce();
    expect(JSON.stringify(logged.mock.calls)).not.toMatch(/the-secret|a-token/);
  });
});

describe('asking for an email', () => {
  let sent;
  const verify = vi.fn(async (token) => {
    if (token !== 'good') throw new HttpError(400, 'not a person');
  });
  const app = testApp({ limits: true, sendEmail: async (email) => void sent.push(email), botCheck: { siteKey: 'site-key', verify } });

  beforeAll(connectTestDB);
  beforeEach(() => {
    sent = [];
    verify.mockClear();
  });
  afterEach(clearTestDB);
  afterAll(closeTestDB);

  describe.each(['/api/auth/signup/start', '/api/auth/password/forgot'])('at %s', (path) => {
    const ask = (body) => request(app).post(path).send({ email: 'dana@example.com', ...body });

    it('works with a passed check', async () => {
      await User.create({ name: 'Dana', email: 'dana@example.com', passwordHash: 'x' });
      expect((await ask({ botToken: 'good' })).status).toBe(202);
      await vi.waitFor(() => expect(sent).toHaveLength(1));
    });

    it('sends and counts nothing without one, so a bot cannot use up an address', async () => {
      const res = await ask({ botToken: 'bad' });
      expect(res.status).toBe(400);
      expect(res.body.error).toBe('not a person');
      await jobsDone(1000);
      expect(sent).toEqual([]);
      expect(await EmailCount.countDocuments()).toBe(0);
    });

    it('does not spend the check on a mistyped address', async () => {
      expect((await ask({ email: 'dana', botToken: 'good' })).status).toBe(400);
      expect(verify).not.toHaveBeenCalled();
    });
  });

  it('tells the page which key to use, or that there is no check', async () => {
    expect((await request(app).get('/api/bot-check')).body).toEqual({ siteKey: 'site-key' });
    expect((await request(testApp()).get('/api/bot-check')).body).toEqual({ siteKey: null });
  });
});
