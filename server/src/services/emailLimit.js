import EmailCount from '../models/EmailCount.js';
import { keyedHash } from './fieldCrypto.js';
import { passOrWait } from './waits.js';

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;
const PER_DAY = 5;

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
