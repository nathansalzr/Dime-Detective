import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import mongoose from 'mongoose';
import request from 'supertest';
import InsightFeedback from '../src/models/InsightFeedback.js';
import { findingId, readFeedback, saveFeedback } from '../src/services/caseFiles/feedback.js';
import { clearTestDB, closeTestDB, connectTestDB } from './setup-db.js';
import { savedUser, signedInAgent, testApp } from './helpers.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const today = new Date().toISOString().slice(0, 10);
const newUser = () => new mongoose.Types.ObjectId().toString();

beforeAll(connectTestDB);
afterEach(clearTestDB);
afterAll(closeTestDB);

const idFor = (user, instance = '2026-11', parts = ['food'], kind = 'category-high') => findingId(user, kind, parts, instance);
const subjectOf = (id) => id.split('.')[1];

// Written straight to the collection, so a test can choose when an answer was given.
async function store(user, id, verdict, daysAgo) {
  const at = new Date(Date.now() - daysAgo * DAY_MS);
  await InsightFeedback.collection.insertOne({ userId: new mongoose.Types.ObjectId(user), findingId: id, verdict, createdAt: at, updatedAt: at });
}

describe('finding ids', () => {
  it('have the agreed shape, hide the words, and differ between users', () => {
    const [a, b] = [newUser(), newUser()];
    expect(idFor(a)).toMatch(/^category-high\.[0-9a-f]{16}\.2026-11$/);
    expect(idFor(a)).not.toContain('food');
    expect(idFor(a)).toBe(idFor(a));
    expect(idFor(a)).not.toBe(idFor(b));
    expect(subjectOf(idFor(a, '2026-10'))).toBe(subjectOf(idFor(a, '2026-11')));
    expect(subjectOf(idFor(a, '2026-11', ['food'], 'unusual-charge'))).not.toBe(subjectOf(idFor(a)));
  });

  it('parts cannot run into each other', () => {
    const user = newUser();
    expect(idFor(user, 'series', ['ab', 'c'], 'recurring-untracked')).not.toBe(idFor(user, 'series', ['a', 'bc'], 'recurring-untracked'));
  });
});

describe('factor', () => {
  // answers are [verdict, days ago], each about another month of the same category
  it.each([
    ['no feedback', [], 1],
    ['one dismissal', [['dismiss', 5]], 1.5],
    ['two dismissals', [['dismiss', 5], ['dismiss', 4]], 2],
    ['three dismissals', [['dismiss', 5], ['dismiss', 4], ['dismiss', 3]], 2],
    ['useful', [['useful', 5]], 0.8],
    ['useful cancels earlier dismissals', [['dismiss', 5], ['dismiss', 4], ['useful', 3]], 0.8],
    ['a dismissal after useful', [['useful', 5], ['dismiss', 4]], 1.5],
    ['two dismissals after useful', [['dismiss', 6], ['useful', 5], ['dismiss', 4], ['dismiss', 3]], 2],
    ['answers older than 180 days', [['dismiss', 182], ['dismiss', 181]], 1],
    ['one old and one live answer', [['dismiss', 182], ['dismiss', 178]], 1.5],
  ])('%s', async (_, answers, expected) => {
    const user = newUser();
    for (const [i, [verdict, daysAgo]] of answers.entries()) await store(user, idFor(user, `2026-0${i + 1}`), verdict, daysAgo);

    const feedback = await readFeedback(user, today);

    expect(feedback.factorFor('category-high', subjectOf(idFor(user)))).toBe(expected);
    expect(feedback.count).toBe(answers.filter(([, daysAgo]) => daysAgo < 180).length);
    // other subjects and kinds are not touched
    expect(feedback.factorFor('category-high', subjectOf(idFor(user, '2026-11', ['rent'])))).toBe(1);
    expect(feedback.factorFor('unusual-charge', subjectOf(idFor(user)))).toBe(1);
  });

  it('a dismissal hides only that exact finding, until it expires', async () => {
    const user = newUser();
    await store(user, idFor(user, '2026-10'), 'dismiss', 10);
    await store(user, idFor(user, '2026-01'), 'dismiss', 181);
    await store(user, idFor(user, '2026-09'), 'useful', 9);

    const feedback = await readFeedback(user, today);

    expect(feedback.isDismissed(idFor(user, '2026-10'))).toBe(true);
    expect(feedback.isDismissed(idFor(user, '2026-11'))).toBe(false);
    expect(feedback.isDismissed(idFor(user, '2026-01'))).toBe(false);
    expect(feedback.isDismissed(idFor(user, '2026-09'))).toBe(false);
    expect(feedback.isUseful(idFor(user, '2026-09'))).toBe(true);
    expect(feedback.isUsefulSubject('category-high', subjectOf(idFor(user)))).toBe(true);
  });
});

describe('stored data', () => {
  it('holds only the agreed fields and expires after 180 days', async () => {
    const user = await savedUser();
    await saveFeedback(user, { findingId: idFor(user), verdict: 'dismiss', note: 'extra', amountCents: 5 });

    const [row] = await InsightFeedback.collection.find().toArray();
    expect(Object.keys(row).filter((key) => key !== '__v').sort()).toEqual(['_id', 'createdAt', 'findingId', 'updatedAt', 'userId', 'verdict']);

    await InsightFeedback.init();
    const indexes = await InsightFeedback.collection.indexes();
    expect(indexes).toContainEqual(expect.objectContaining({ key: { userId: 1, findingId: 1 }, unique: true }));
    expect(indexes).toContainEqual(expect.objectContaining({ key: { updatedAt: 1 }, expireAfterSeconds: 180 * 24 * 60 * 60 }));
  });

  it('keeps the newest 500 per user', async () => {
    const [user, other] = [await savedUser(), newUser()];
    const row = (owner, i) => {
      const at = new Date(Date.now() - (600 - i) * 1000);
      return { userId: new mongoose.Types.ObjectId(owner), findingId: idFor(owner, `n${i}`), verdict: 'dismiss', createdAt: at, updatedAt: at };
    };
    await InsightFeedback.collection.insertMany([...Array.from({ length: 500 }, (_, i) => row(user, i)), row(other, 0)]);

    await saveFeedback(user, { findingId: idFor(user, 'newest'), verdict: 'useful' });

    expect(await InsightFeedback.countDocuments({ userId: user })).toBe(500);
    expect(await InsightFeedback.countDocuments({ userId: user, findingId: idFor(user, 'n0') })).toBe(0);
    expect(await InsightFeedback.countDocuments({ userId: user, findingId: { $in: [idFor(user, 'n1'), idFor(user, 'newest')] } })).toBe(2);
    expect(await InsightFeedback.countDocuments({ userId: other })).toBe(1);
  });
});

describe('feedback routes', () => {
  const app = testApp();
  const post = (agent, body) => agent.post('/api/insights/feedback').send(body);

  it('save, change, take back and start fresh, with the count in every answer', async () => {
    const { agent, user } = await signedInAgent(app);
    const [first, second] = [idFor(user.id, '2026-10'), idFor(user.id, '2026-11')];

    const saved = await post(agent, { findingId: first, verdict: 'dismiss' });
    expect(saved.status).toBe(200);
    expect(saved.body).toEqual({ feedback: { findingId: first, verdict: 'dismiss' }, feedbackCount: 1 });

    expect((await post(agent, { findingId: second, verdict: 'useful' })).body.feedbackCount).toBe(2);
    expect((await post(agent, { findingId: first, verdict: 'useful' })).body).toEqual({ feedback: { findingId: first, verdict: 'useful' }, feedbackCount: 2 });

    const back = await agent.delete(`/api/insights/feedback/${first}`);
    expect(back.status).toBe(200);
    expect(back.body).toEqual({ feedbackCount: 1 });
    expect((await agent.delete(`/api/insights/feedback/${first}`)).body).toEqual({ feedbackCount: 1 }); // nothing left to delete
    expect((await agent.get('/api/insights/findings')).body.feedbackCount).toBe(1);

    expect((await agent.delete('/api/insights/feedback')).status).toBe(204);
    expect((await agent.get('/api/insights/findings')).body.feedbackCount).toBe(0);
  });

  it('answering again restarts the 180 days', async () => {
    const { agent, user } = await signedInAgent(app);
    await store(user.id, idFor(user.id), 'dismiss', 170);

    await post(agent, { findingId: idFor(user.id), verdict: 'dismiss' });

    const row = await InsightFeedback.findOne({ userId: user.id });
    expect(Date.now() - row.updatedAt.getTime()).toBeLessThan(DAY_MS);
  });

  it('the same request twice at once is saved once', async () => {
    const { agent, user } = await signedInAgent(app);
    const body = { findingId: idFor(user.id), verdict: 'dismiss' };

    const answers = await Promise.all([1, 2, 3, 4].map(() => post(agent, body)));

    expect(answers.map((res) => res.status)).toEqual([200, 200, 200, 200]);
    expect(await InsightFeedback.countDocuments({ userId: user.id })).toBe(1);
  });

  it('rejects anything malformed', async () => {
    const { agent, user } = await signedInAgent(app);
    const good = idFor(user.id);

    for (const bad of [undefined, 5, null, {}, { $ne: '' }, [good], '', 'nope', `${good}\n`, good.toUpperCase(), good.replace('category-high', 'over-budget')]) {
      const res = await post(agent, { findingId: bad, verdict: 'dismiss' });
      expect(res.status, JSON.stringify(bad)).toBe(400);
      expect(res.body).toEqual({ error: 'findingId is not valid' });
    }
    for (const verdict of [undefined, 'hide', { $gt: '' }]) {
      const res = await post(agent, { findingId: good, verdict });
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ error: "verdict must be 'useful' or 'dismiss'" });
    }
    expect((await agent.post('/api/insights/feedback')).status).toBe(400); // no body at all
    const res = await agent.delete('/api/insights/feedback/nope');
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'findingId is not valid' });
    expect(await InsightFeedback.countDocuments()).toBe(0);
  });

  it('needs a login', async () => {
    const id = idFor(newUser());
    const anonymous = request(app);
    const answers = await Promise.all([
      anonymous.get('/api/insights/findings'),
      anonymous.post('/api/insights/feedback').send({ findingId: id, verdict: 'dismiss' }),
      anonymous.delete(`/api/insights/feedback/${id}`),
      anonymous.delete('/api/insights/feedback'),
    ]);
    for (const res of answers) {
      expect(res.status).toBe(401);
      expect(res.body).toEqual({ error: 'Not logged in' });
    }
  });
});
