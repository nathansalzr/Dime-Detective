import { createHash } from 'node:crypto';
import LoginAttempt from '../models/LoginAttempt.js';
import { HttpError } from '../middleware/errors.js';

const FREE_TRIES = 5;
const FIRST_WAIT_MS = 30_000;
const LONGEST_WAIT_MS = 15 * 60_000;
const FORGET_MS = 24 * 60 * 60_000;

const DUPLICATE_KEY = 11000;

export function tooManyAttempts(waitMs) {
  const seconds = Math.max(1, Math.ceil(waitMs / 1000));
  const minutes = Math.ceil(seconds / 60);
  const wait = seconds <= 60 ? `${seconds} second${seconds === 1 ? '' : 's'}` : `${minutes} minutes`;
  return new HttpError(429, `Too many attempts. Try again in ${wait}.`, { retryAfter: seconds });
}

const hash = (key) => createHash('sha256').update(key).digest('hex');

// Call before checking a password. It counts the try first and forgets it if the password
// was right (clearAttempts): counting afterwards would let many guesses sent at the same
// moment all through. From the fifth try on, each one starts a wait: 30 seconds, then
// twice as long each time, up to 15 minutes. `key` says whose password it is.
export async function countAttempt(key) {
  const _id = hash(key);
  const now = new Date();
  const wait = { $min: [{ $multiply: [FIRST_WAIT_MS, { $pow: [2, { $subtract: ['$fails', FREE_TRIES] }] }] }, LONGEST_WAIT_MS] };
  const update = [
    { $set: { fails: { $add: [{ $ifNull: ['$fails', 0] }, 1] }, expiresAt: new Date(now.getTime() + FORGET_MS) } },
    { $set: { waitUntil: { $cond: [{ $lt: ['$fails', FREE_TRIES] }, new Date(0), { $add: [now, wait] }] } } },
  ];

  // One database step, so tries that arrive together are counted one after the other.
  // While a wait is running nothing matches, the upsert tries to add a second record for
  // the same account, and MongoDB refuses it. Two first tries at once can do that too, so
  // look at the record, and try again if there is no wait.
  for (;;) {
    try {
      await LoginAttempt.updateOne({ _id, waitUntil: { $lte: now } }, update, { upsert: true, updatePipeline: true });
      return;
    } catch (err) {
      if (err.code !== DUPLICATE_KEY) throw err;
      const current = await LoginAttempt.findById(_id);
      const waitMs = current ? current.waitUntil - now : 0;
      if (waitMs > 0) throw tooManyAttempts(waitMs);
    }
  }
}

export const clearAttempts = (key) => LoginAttempt.deleteOne({ _id: hash(key) });
