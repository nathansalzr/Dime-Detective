import { HttpError } from '../middleware/errors.js';

// Cloudflare Turnstile. The page gets a token from it once Cloudflare believes a person is
// there, and the server asks Cloudflare whether that token is real.
export const BOT_CHECK_ORIGIN = 'https://challenges.cloudflare.com';
const VERIFY = `${BOT_CHECK_ORIGIN}/turnstile/v0/siteverify`;
const MAX_TOKEN_LENGTH = 2048;
// These are about the visitor's token. Any other error is about our key or Cloudflare.
const BAD_TOKEN = ['missing-input-response', 'invalid-input-response', 'timeout-or-duplicate'];

// `verify` throws unless the token is good. If Cloudflare can't answer, nobody gets through:
// otherwise a bot would only have to wait for that moment.
export function createBotCheck({ siteKey, secretKey, fetch = globalThis.fetch, timeoutMs = 5000 }) {
  async function verify(token) {
    const notPassed = () => new HttpError(400, "We couldn't confirm that you're a person. Wait for the check to finish, then try again.");
    if (typeof token !== 'string' || token === '' || token.length > MAX_TOKEN_LENGTH) throw notPassed();

    let result;
    try {
      const res = await fetch(VERIFY, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ secret: secretKey, response: token }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      result = await res.json();
      if (result.success === true) return;
    } catch (err) {
      result = { 'error-codes': [err.name] };
    }
    const codes = [result['error-codes'] ?? []].flat();
    if (codes.some((code) => BAD_TOKEN.includes(code))) throw notPassed();
    console.error('The bot check did not work:', codes.join(', ') || 'no reason given');
    throw new HttpError(503, "The check that you're a person isn't working right now. Please try again in a few minutes.");
  }

  return { siteKey, verify };
}
