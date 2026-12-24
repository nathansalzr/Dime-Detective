import { createHash } from 'node:crypto';
import { HttpError } from '../../middleware/errors.js';
import InsightFeedback, { FEEDBACK_DAYS, FINDING_ID, VERDICTS } from '../../models/InsightFeedback.js';
import { dropIfOwnerGone } from '../ownerCheck.js';
import { addDays, toUtcDate, utcToday } from './dates.js';

export const MAX_ENTRIES = 500; // per user

// userId is part of the hash, so two users never share an id for the same category. This
// keeps the user's words out of the collection and out of URLs; it is not encryption.
function subjectOf(userId, kind, parts) {
  return createHash('sha256')
    .update(JSON.stringify([String(userId), kind, ...parts]))
    .digest('hex')
    .slice(0, 16);
}

export const findingId = (userId, kind, parts, instance) => `${kind}.${subjectOf(userId, kind, parts)}.${instance}`;

// MongoDB removes expired entries with a delay, so every read filters by date as well.
const live = (userId, today) => ({ userId, updatedAt: { $gte: toUtcDate(addDays(today, -FEEDBACK_DAYS)) } });

const countLive = (userId) => InsightFeedback.countDocuments(live(userId, utcToday()));

export async function readFeedback(userId, today) {
  const entries = await InsightFeedback.find(live(userId, today)).lean();
  const verdicts = new Map(entries.map((e) => [e.findingId, e.verdict]));

  // the latest "useful" cancels every dismissal before it
  function answers(kind, subject) {
    const about = entries.filter((e) => e.findingId.startsWith(`${kind}.${subject}.`));
    const useful = Math.max(...about.filter((e) => e.verdict === 'useful').map((e) => e.updatedAt.getTime())); // -Infinity if none
    const dismissals = about.filter((e) => e.verdict === 'dismiss' && e.updatedAt.getTime() > useful).length;
    return { markedUseful: useful > -Infinity && dismissals === 0, dismissals };
  }

  return {
    count: entries.length,
    isDismissed: (id) => verdicts.get(id) === 'dismiss',
    isUseful: (id) => verdicts.get(id) === 'useful',
    // how much bigger (or smaller) a difference must be before this subject is shown again
    factorFor(kind, subject) {
      const { markedUseful, dismissals } = answers(kind, subject);
      if (dismissals >= 2) return 2;
      if (dismissals === 1) return 1.5;
      return markedUseful ? 0.8 : 1;
    },
    isUsefulSubject: (kind, subject) => answers(kind, subject).markedUseful,
  };
}

function checkFindingId(value) {
  if (typeof value !== 'string' || !FINDING_ID.test(value)) throw new HttpError(400, 'findingId is not valid');
  return value;
}

// Drops the oldest answers past the limit.
async function trim(userId) {
  const extra = await InsightFeedback.find({ userId }, { _id: 1 }).sort({ updatedAt: -1, _id: -1 }).skip(MAX_ENTRIES).lean();
  if (extra.length > 0) await InsightFeedback.deleteMany({ userId, _id: { $in: extra.map((e) => e._id) } });
}

// Answering again replaces the verdict and restarts the 180 days.
export async function saveFeedback(userId, body) {
  const { findingId: id, verdict } = body ?? {};
  checkFindingId(id);
  if (!VERDICTS.includes(verdict)) throw new HttpError(400, "verdict must be 'useful' or 'dismiss'");

  const save = () => InsightFeedback.updateOne({ userId, findingId: id }, { $set: { verdict } }, { upsert: true, runValidators: true });
  try {
    await save();
  } catch (err) {
    // two copies of the same click got here at once and the unique index stopped the
    // second insert; the entry exists now, so this time it is an update
    if (err.code !== 11000) throw err;
    await save();
  }
  await dropIfOwnerGone(InsightFeedback, { userId, findingId: id });
  await trim(userId);
  return { feedback: { findingId: id, verdict }, feedbackCount: await countLive(userId) };
}

// Taking back an answer that isn't there is fine: the result is the same.
export async function removeFeedback(userId, id) {
  await InsightFeedback.deleteOne({ userId, findingId: checkFindingId(id) });
  return { feedbackCount: await countLive(userId) };
}

export async function clearFeedback(userId) {
  await InsightFeedback.deleteMany({ userId });
}
