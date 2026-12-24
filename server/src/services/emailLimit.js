import EmailCount from '../models/EmailCount.js';
import { HttpError } from '../middleware/errors.js';
import { keyedHash } from './fieldCrypto.js';
import { passOrWait } from './waits.js';

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;
const PER_DAY = 5;
// Resend's free plan sends 100 emails a day. The other 40 are kept for password resets and
// the rest, so that sign-ups can never use them up.
const SIGNUPS_PER_DAY = 60;

const recordId = (kind, email) => keyedHash(`mail:${kind}:${email}`);

export const clearEmailCount = (kind, email) => EmailCount.deleteOne({ _id: recordId(kind, email) });

// Call before sending a link: one a minute and five a day for each address and kind, so
// nobody can fill someone else's inbox. Throws a 429 when it is too soon.
export async function countEmail(kind, email) {
  const now = new Date();
  const later = (ms) => new Date(now.getTime() + ms);
  const sameDay = { $gt: ['$dayEnds', now] }; // also false when there is no record yet
  await passOrWait(EmailCount, recordId(kind, email), 'nextAt', now, [
    { $set: { count: { $cond: [sameDay, { $add: ['$count', 1] }, 1] }, dayEnds: { $cond: [sameDay, '$dayEnds', later(DAY_MS)] } } },
    { $set: { nextAt: { $cond: [{ $gte: ['$count', PER_DAY] }, '$dayEnds', later(MINUTE_MS)] } } },
  ]);
}

// Call before a sign-up email, after countEmail. Counts all of them together, by the same
// day as Resend: from midnight to midnight UTC. Throws a 503 when today's are used up.
export async function countSignupToday(now = new Date()) {
  const midnight = new Date(Math.floor(now.getTime() / DAY_MS + 1) * DAY_MS);
  const sameDay = { $gt: ['$dayEnds', now] };
  try {
    await passOrWait(EmailCount, 'all-signups', 'nextAt', now, [
      { $set: { count: { $cond: [sameDay, { $add: ['$count', 1] }, 1] }, dayEnds: midnight } },
      { $set: { nextAt: { $cond: [{ $gte: ['$count', SIGNUPS_PER_DAY] }, '$dayEnds', new Date(0)] } } },
    ]);
  } catch (err) {
    if (err.status !== 429) throw err;
    throw new HttpError(503, 'Too many people signed up today. Please try again tomorrow.', { retryAfter: err.retryAfter });
  }
}
