import LoginAttempt from '../models/LoginAttempt.js';
import { keyedHash } from './fieldCrypto.js';
import { passOrWait } from './waits.js';

const FREE_TRIES = 5;
const FIRST_WAIT_MS = 30_000;
const LONGEST_WAIT_MS = 15 * 60_000;
const FORGET_MS = 24 * 60 * 60_000;

// Call before checking a password. It counts the try first and forgets it if the password
// was right (clearAttempts): counting afterwards would let many guesses sent at the same
// moment all through. From the fifth try on, each one starts a wait: 30 seconds, then
// twice as long each time, up to 15 minutes. `key` says whose password it is.
export async function countAttempt(key) {
  const _id = keyedHash(key);
  const now = new Date();
  const wait = { $min: [{ $multiply: [FIRST_WAIT_MS, { $pow: [2, { $subtract: ['$fails', FREE_TRIES] }] }] }, LONGEST_WAIT_MS] };
  const update = [
    { $set: { fails: { $add: [{ $ifNull: ['$fails', 0] }, 1] }, expiresAt: new Date(now.getTime() + FORGET_MS) } },
    { $set: { waitUntil: { $cond: [{ $lt: ['$fails', FREE_TRIES] }, new Date(0), { $add: [now, wait] }] } } },
  ];

  await passOrWait(LoginAttempt, _id, 'waitUntil', now, update);
}

export const clearAttempts = (key) => LoginAttempt.deleteOne({ _id: keyedHash(key) });
