import { createHash } from 'node:crypto';

const LIST = 'https://api.pwnedpasswords.com/range/';

// Is this password in a known data leak? Asks Have I Been Pwned without telling it the
// password: only the first five characters of its hash are sent, the service answers with
// every leaked hash that starts that way, and the comparison happens here.
// If the service can't answer, the password is accepted: it must not stop a sign-up.
export async function isLeakedPassword(password, { fetch = globalThis.fetch, timeoutMs = 3000 } = {}) {
  const hash = createHash('sha1').update(password).digest('hex').toUpperCase();
  const rest = hash.slice(5);
  try {
    const res = await fetch(LIST + hash.slice(0, 5), {
      headers: { 'Add-Padding': 'true' }, // hides from onlookers how long the real answer is
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) throw new Error(`status ${res.status}`);
    const lines = (await res.text()).split('\n').map((line) => line.trim().split(':'));
    return lines.some(([found, count]) => found === rest && Number(count) > 0); // padding has count 0
  } catch (err) {
    console.warn('Could not check a new password against known leaks:', err.message);
    return false;
  }
}
