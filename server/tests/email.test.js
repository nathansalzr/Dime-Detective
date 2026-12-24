import { describe, expect, it, vi } from 'vitest';
import { createMailer } from '../src/services/email.js';

const settings = { apiKey: 're_test', from: 'Dime Detective <hello@mail.dime.example>' };
const message = { to: 'dana@example.com', subject: 'Hello', text: 'A link' };

describe('createMailer', () => {
  it('sends through Resend', async () => {
    const fetch = vi.fn(async () => new Response('{"id":"1"}'));
    await createMailer({ ...settings, fetch })(message);

    const [url, options] = fetch.mock.calls[0];
    expect(url).toBe('https://api.resend.com/emails');
    expect(options.method).toBe('POST');
    expect(options.headers.Authorization).toBe('Bearer re_test');
    expect(JSON.parse(options.body)).toEqual({ from: settings.from, to: ['dana@example.com'], subject: 'Hello', text: 'A link' });
  });

  it('reports a refusal by its number only, because the answer can repeat the address', async () => {
    const fetch = async () => new Response('dana@example.com is not allowed', { status: 422 });
    await expect(createMailer({ ...settings, fetch })(message)).rejects.toThrow(/^The email service answered 422$/);
  });

  it('gives up when the service is too slow', async () => {
    const fetch = (url, { signal }) => new Promise((resolve, reject) => { signal.onabort = () => reject(signal.reason); });
    await expect(createMailer({ ...settings, fetch, timeoutMs: 20 })(message)).rejects.toThrow();
  });
});
