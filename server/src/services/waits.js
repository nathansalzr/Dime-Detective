import { HttpError } from '../middleware/errors.js';

const DUPLICATE_KEY = 11000;
const plural = (count, unit) => `${count} ${unit}${count === 1 ? '' : 's'}`;

function inWords(seconds) {
  if (seconds <= 60) return plural(seconds, 'second');
  const minutes = Math.ceil(seconds / 60);
  return minutes <= 60 ? plural(minutes, 'minute') : plural(Math.ceil(minutes / 60), 'hour');
}

export function tooManyAttempts(waitMs) {
  const seconds = Math.max(1, Math.ceil(waitMs / 1000));
  return new HttpError(429, `Too many attempts. Try again in ${inWords(seconds)}.`, { retryAfter: seconds });
}

// Applies `update` to a record that is not waiting, or makes the record. If it is waiting
// (the date in `field` hasn't come yet), throws a 429.
//
// One database step, so requests that arrive together are counted one after the other.
// While a wait is running nothing matches, the upsert tries to add a second record with
// the same id, and MongoDB refuses it. Two first requests at once can do that too, so
// look at the record, and try again if there is no wait.
export async function passOrWait(Model, _id, field, now, update) {
  for (;;) {
    try {
      await Model.updateOne({ _id, [field]: { $lte: now } }, update, { upsert: true, updatePipeline: true });
      return;
    } catch (err) {
      if (err.code !== DUPLICATE_KEY) throw err;
      const current = await Model.findById(_id);
      const waitMs = current ? current[field] - now : 0;
      if (waitMs > 0) throw tooManyAttempts(waitMs);
    }
  }
}
