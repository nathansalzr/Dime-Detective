import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import mongoose from 'mongoose';
import Bill from '../src/models/Bill.js';
import Budget from '../src/models/Budget.js';
import Goal from '../src/models/Goal.js';
import InsightFeedback from '../src/models/InsightFeedback.js';
import Transaction from '../src/models/Transaction.js';
import { findingId, saveFeedback } from '../src/services/caseFiles/feedback.js';
import { getFindings } from '../src/services/caseFiles/index.js';
import { getSummary } from '../src/services/reports.js';
import { clearTestDB, closeTestDB, connectTestDB } from './setup-db.js';
import { signedInAgent, testApp } from './helpers.js';
import { SIX_MONTHS, bill, day, refund, tracked, tx, valueOf } from './caseFiles.helpers.js';

// The whole path: database, detectors, feedback, order and wording.

let user;

beforeAll(connectTestDB);
beforeEach(() => {
  user = new mongoose.Types.ObjectId().toString();
});
afterEach(clearTestDB);
afterAll(closeTestDB);

const own = (rows, owner) => rows.map((row) => ({ ...row, userId: owner }));
async function seed({ transactions = [], bills = [], goals = [], budgets = [] }, owner = user) {
  await Promise.all([
    Transaction.insertMany(own(transactions, owner)),
    Bill.insertMany(own(bills, owner)),
    Goal.insertMany(own(goals, owner)),
    Budget.insertMany(own(budgets, owner)),
  ]);
}

const TODAY = '2026-11-20';
const look = (today = TODAY, owner = user) => getFindings(owner, { month: today.slice(0, 7) }, { today });
const brief = ({ findings }) => findings.map((f) => `${f.kind}: ${f.title}`);
const answer = (verdict, kind, parts, instance) => saveFeedback(user, { findingId: findingId(user, kind, parts, instance), verdict });

// Six months with one ordinary charge of `cents` a month in `category`.
const steady = (category, cents = 20000) => SIX_MONTHS.map((m, i) => tx(`${m}-1${i % 2 ? 0 : 9}`, category, cents));
const filler = () => SIX_MONTHS.flatMap(tracked);
// Two $20.00 charges a month, then one large one in November.
const spike = (category, cents) => {
  const normal = SIX_MONTHS.flatMap((m, i) => [tx(`${m}-${10 + (i % 2) * 4}`, category, 2000), tx(`${m}-${11 + (i % 2) * 9}`, category, 2000)]);
  const charge = tx('2026-11-05', category, cents);
  return { normal, charge, rows: [...normal, charge] };
};

describe('history states (plan 3.9)', () => {
  it('a new account: none, no findings, no errors', async () => {
    expect(await look()).toMatchObject({
      month: '2026-11',
      asOf: '2026-11-20',
      history: { state: 'none', monthsUsed: 0, monthsNeeded: 3 },
      forecast: null,
      findings: [],
      feedbackCount: 0,
    });
  });

  it('learning below 3 months, ready from 3', async () => {
    await seed({ transactions: SIX_MONTHS.slice(-2).flatMap(tracked) });
    expect((await look()).history).toEqual({ state: 'learning', monthsUsed: 2, monthsNeeded: 3 });

    await seed({ transactions: tracked('2026-08') });
    expect((await look()).history).toEqual({ state: 'ready', monthsUsed: 3, monthsNeeded: 3 });
  });

  it('asOf is the last day of a past month, and a bad month is refused', async () => {
    const past = await getFindings(user, { month: '2026-09' }, { today: TODAY });
    expect(past.asOf).toBe('2026-09-30');
    await expect(getFindings(user, { month: '2026-13' }, { today: TODAY })).rejects.toThrow('month must be YYYY-MM');
  });

  it('reads at most 5,000 transactions, and then drops the oldest month', async () => {
    const months = ['2026-07', '2026-08', '2026-09', '2026-10'];
    const rows = months.flatMap((m, i) => Array.from({ length: i === 3 ? 4991 : 3 }, () => tx(`${m}-01`, 'Food', 100)));
    await seed({ transactions: rows }); // exactly 5,000
    expect((await look()).history.monthsUsed).toBe(4);

    await seed({ transactions: [tx('2026-10-02', 'Food', 100)] });
    expect((await look()).history.monthsUsed).toBe(3);
  });
});

describe('what explains what (plan 3.8)', () => {
  it('an unusual charge explains its category, and dismissing it does not bring the category up', async () => {
    const { rows, charge } = spike('Tools', 30000);
    await seed({ transactions: [...filler(), ...rows] });
    const before = await look();
    expect(before.findings.map((f) => f.kind)).toEqual(['unusual-charge']);

    await saveFeedback(user, { findingId: before.findings[0].id, verdict: 'dismiss' });

    expect(before.findings[0].id.endsWith(`.${charge._id}`)).toBe(true);
    expect((await look()).findings).toEqual([]);
  });

  it('nor does an earlier dismissal that hides the charge through the factor', async () => {
    await seed({ transactions: [...filler(), ...spike('Tools', 8000).rows] }); // excess 6000: over 5000, under 7500
    expect((await look()).findings.map((f) => f.kind)).toEqual(['unusual-charge']);

    await answer('dismiss', 'unusual-charge', ['tools'], '000000000000000000000001');

    expect((await look()).findings).toEqual([]);
  });

  it('a category whose charge was only cut by the cap is still shown', async () => {
    await seed({ transactions: [...filler(), ...spike('Tools', 30000).rows, ...spike('Toys', 25000).rows, ...spike('Books', 20000).rows] });

    expect(brief(await look())).toEqual([
      'unusual-charge: Unusually large Tools charge',
      'unusual-charge: Unusually large Toys charge',
      'category-high: Books is above your normal month',
    ]);
  });

  it('a category that is high even without the charge is shown next to it', async () => {
    const { rows } = spike('Tools', 30000);
    await seed({ transactions: [...filler(), ...rows, ...['01', '02', '03', '04'].map((d) => tx(`2026-11-${d}`, 'Tools', 2100))] });

    expect((await look()).findings.map((f) => f.kind)).toEqual(['unusual-charge', 'category-high']);
  });
});

describe('feedback changes what shows, never a figure', () => {
  const food = (cents) => [...filler(), ...steady('Food'), tx('2026-11-05', 'Food', cents)];

  it('"useful" on an earlier month lets a finding in from 0.8 of the margin', async () => {
    await seed({ transactions: food(24800) }); // margin 6000, so 0.8 x is 4800
    expect((await look()).findings).toEqual([]);

    await answer('useful', 'category-high', ['food'], '2026-10');

    const [found] = (await look()).findings;
    expect(found.title).toBe('Food is above your normal month');
    expect(valueOf(found, 'Flagged from')).toBe('$248.00');
    expect(found.method).toContain('$248.00');
    expect(found.feedback).toBeNull(); // this exact finding has no answer yet
  });

  it('one cent below 0.8 stays out', async () => {
    await seed({ transactions: food(24799) });
    await answer('useful', 'category-high', ['food'], '2026-10');

    expect((await look()).findings).toEqual([]);
  });

  it.each([
    [1, 28999, 29000, '$290.00'],
    [2, 31999, 32000, '$320.00'],
  ])('after %i dismissals the difference must be bigger', async (count, below, at, limit) => {
    for (let i = 0; i < count; i += 1) await answer('dismiss', 'category-high', ['food'], `2026-0${i + 1}`);
    await seed({ transactions: food(below) });
    expect((await look()).findings).toEqual([]);

    await seed({ transactions: [tx('2026-11-06', 'Food', at - below)] });
    const [found] = (await look()).findings;
    expect(valueOf(found, 'Flagged from')).toBe(limit);
    expect(valueOf(found, 'Typical month')).toBe('$200.00');
  });

  it('"useful" marks that finding and hides nothing', async () => {
    await seed({ transactions: food(40000) });
    const [found] = (await look()).findings;
    await saveFeedback(user, { findingId: found.id, verdict: 'useful' });

    const after = await look();
    expect(after.feedbackCount).toBe(1);
    expect(after.findings[0]).toMatchObject({ id: found.id, feedback: 'useful', summary: found.summary });
  });

  it('a dismissed bill notice comes back 2 days before it is due, and then stays', async () => {
    await seed({ bills: [bill('Phone', 4500, '2026-11-23')] });
    const [early] = (await look('2026-11-20')).findings;
    expect(early).toMatchObject({ kind: 'bill-upcoming', dismissible: true });

    await saveFeedback(user, { findingId: early.id, verdict: 'dismiss' });

    expect((await look('2026-11-20')).findings).toEqual([]);
    expect((await look('2026-11-21')).findings).toMatchObject([{ id: early.id, dismissible: false, severity: 'medium' }]);
  });
});

describe('caps and order', () => {
  it('at most 3 categories, largest difference first', async () => {
    const names = { Aa: 40000, Bb: 70000, Cc: 60000, Dd: 50000 };
    await seed({ transactions: [...filler(), ...Object.entries(names).flatMap(([c, now]) => [...steady(c), tx('2026-11-05', c, now)])] });

    expect((await look()).findings.map((f) => f.title.slice(0, 2))).toEqual(['Bb', 'Cc', 'Dd']);
  });

  it('at most 2 repeats and 3 recurring charges, but every bill', async () => {
    const pair = (note, cents) => [1, 2].map(() => tx('2026-11-05', 'Fun', cents, { note }));
    const series = (note, cents) => ['2026-09-05', '2026-10-05', '2026-11-05'].map((d) => tx(d, 'Subs', cents, { note }));
    await seed({
      transactions: [
        ...pair('Small', 1500), ...pair('Large', 9500), ...pair('Middle', 5500),
        ...series('S1', 1000), ...series('S2', 4000), ...series('S3', 3000), ...series('S4', 2000),
      ],
      bills: ['24', '23', '27', '26', '25'].map((d) => bill(`Bill ${d}`, 90000, `2026-11-${d}`)),
    });

    expect(brief(await look())).toEqual([
      'possible-duplicate: Possible repeat: Large',
      'possible-duplicate: Possible repeat: Middle',
      ...['23', '24', '25', '26', '27'].map((d) => `bill-upcoming: Bill ${d} is due soon`),
      ...['S2', 'S3', 'S4'].map((s) => `recurring-untracked: ${s} looks recurring`),
    ]);
  });

  it('severity first, then what the user marked useful, then the kind', async () => {
    await seed({
      transactions: [
        ...filler(),
        ...spike('Tools', 30000).rows,
        ...steady('Food'),
        tx('2026-11-05', 'Food', 90000),
        ...[1, 2].map(() => tx('2026-11-06', 'Fun', 2000, { note: 'Cinema' })),
      ],
      bills: [bill('Phone', 4500, '2026-11-21'), bill('Water', 3000, '2026-11-25')],
    });
    const kinds = async () => (await look()).findings.map((f) => f.kind);
    expect(await kinds()).toEqual(['bill-upcoming', 'possible-duplicate', 'unusual-charge', 'category-high', 'bill-upcoming']);

    await answer('useful', 'category-high', ['food'], '2026-08');

    expect(await kinds()).toEqual(['category-high', 'bill-upcoming', 'possible-duplicate', 'unusual-charge', 'bill-upcoming']);
  });
});

describe('agreement with the rest of the app', () => {
  it('every total is the dashboard figure, to the cent', async () => {
    const month = (m, i) => [tx(`${m}-02`, 'Eating Out', 7333 + i), tx(`${m}-09`, 'eating out', 6667), tx(`${m}-10`, 'Eating  Out', 999)];
    // several ordinary charges, so no single one explains the category
    const now = [...['02', '03', '06', '07'].map((d) => tx(`2026-11-${d}`, 'EATING OUT', 10001)), tx('2026-11-28', 'Eating Out', 1002), tx('2026-11-04', 'Trip', 5000), refund('2026-11-05', 'Eating Out', 1002)];
    await seed({ transactions: [...filler(), ...SIX_MONTHS.flatMap(month), ...now], goals: [{ name: 'Trip', targetCents: 100000, deadline: day('2027-06-01') }] });

    const found = (await look()).findings.find((f) => f.kind === 'category-high');
    const dashboard = async (m) => {
      const row = (await getSummary(user, { month: m })).byCategory.find((c) => c.category.toLowerCase() === 'eating out');
      return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(row.expenseCents / 100);
    };
    expect(valueOf(found, 'This month')).toBe(await dashboard('2026-11'));
    expect(valueOf(found, 'May 2026')).toBe(await dashboard('2026-05'));
    expect(valueOf(found, 'October 2026')).toBe(await dashboard('2026-10'));
  });

  it('points to the four-rules clue about the same category', async () => {
    await seed({ transactions: [...filler(), ...steady('Food'), tx('2026-11-05', 'Food', 90000), ...steady('Rides'), tx('2026-11-05', 'Rides', 50000)] });
    const { findings } = await look();

    expect(findings.map((f) => [f.title.split(' ')[0], f.relatedClue])).toEqual([['Food', 'spending-jump'], ['Rides', null]]);
  });
});

describe('GET /api/insights/findings', () => {
  const app = testApp();

  // Uses the real current day, because the route does.
  const now = new Date().toISOString().slice(0, 10);
  const inDays = (n) => new Date(Date.parse(now) + n * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const duplicate = () => [1, 2].map(() => tx(now, 'Fun', 2000, { note: 'Cinema' }));

  it('answers with the agreed shape', async () => {
    const { agent, user: me } = await signedInAgent(app);
    await seed({ transactions: duplicate() }, me.id);

    const res = await agent.get('/api/insights/findings');

    expect(res.status).toBe(200);
    expect(Object.keys(res.body).sort()).toEqual(['asOf', 'feedbackCount', 'findings', 'forecast', 'history', 'month']);
    expect(res.body.month).toBe(now.slice(0, 7));
    expect(res.body.findings).toEqual([
      {
        id: expect.stringMatching(/^possible-duplicate\.[0-9a-f]{16}\.[0-9a-f]{24}$/),
        kind: 'possible-duplicate',
        severity: 'medium',
        title: 'Possible repeat: Cinema',
        summary: expect.stringMatching(/^Cinema for \$20\.00 is recorded more than once on /),
        confidence: { level: 'medium', basis: 'Same date, amount, category and note' },
        evidence: expect.any(Array),
        method: expect.any(String),
        dismissible: true,
        feedback: null,
        relatedClue: null,
      },
    ]);
  });

  it('a malformed month is a 400', async () => {
    const { agent } = await signedInAgent(app);
    for (const month of ['2026-13', 'abc', '']) {
      const res = await agent.get('/api/insights/findings').query({ month });
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ error: 'month must be YYYY-MM' });
    }
  });

  it('feedback on everything never hides the four rules or a bill due within 2 days', async () => {
    const { agent, user: me } = await signedInAgent(app);
    await seed(
      {
        transactions: duplicate(),
        bills: [bill('Late', 4500, '2020-01-01'), bill('Tomorrow', 3000, inDays(1)), bill('Soon', 2000, inDays(4))],
        budgets: [{ category: 'Fun', limitCents: 1000, period: now.slice(0, 7) }],
      },
      me.id,
    );
    const rulesBefore = (await agent.get('/api/insights')).body;
    expect(rulesBefore.clues.map((c) => c.id)).toEqual(expect.arrayContaining(['over-budget', 'overdue-bills', 'spending-over-income']));
    const { findings } = (await agent.get('/api/insights/findings')).body;
    expect(findings).toHaveLength(3);

    for (const { id } of findings) await agent.post('/api/insights/feedback').send({ findingId: id, verdict: 'dismiss' });

    expect((await agent.get('/api/insights')).body).toEqual(rulesBefore);
    const left = (await agent.get('/api/insights/findings')).body.findings;
    expect(left.map((f) => f.title)).toEqual(['Tomorrow is due soon']);
  });

  it("another user's data and feedback never change mine", async () => {
    const mine = await signedInAgent(app);
    const theirs = await signedInAgent(app);
    await seed({ transactions: duplicate() }, mine.user.id);
    const [{ id }] = (await mine.agent.get('/api/insights/findings')).body.findings;
    await mine.agent.post('/api/insights/feedback').send({ findingId: id, verdict: 'useful' });
    const before = (await mine.agent.get('/api/insights/findings')).body;

    await seed(
      {
        transactions: [tx(now, 'Fun', 2000, { note: 'Cinema' }), ...tracked(now.slice(0, 7)), refund(now, 'Fun', 2000)],
        bills: [bill('Cinema', 2000, inDays(1))],
        goals: [{ name: 'Fun', targetCents: 1000, deadline: day('2030-01-01') }],
      },
      theirs.user.id,
    );
    const mineNow = async () => (await mine.agent.get('/api/insights/findings')).body;
    await theirs.agent.post('/api/insights/feedback').send({ findingId: id, verdict: 'dismiss' });
    expect(await InsightFeedback.countDocuments({ userId: theirs.user.id, findingId: id })).toBe(1);
    expect(await mineNow()).toEqual(before); // while their dismissal of the very same id exists

    await theirs.agent.delete(`/api/insights/feedback/${id}`);
    expect(await mineNow()).toEqual(before);
    await theirs.agent.post('/api/insights/feedback').send({ findingId: id, verdict: 'dismiss' });
    await theirs.agent.delete('/api/insights/feedback');

    expect(await mineNow()).toEqual(before);
    expect(await InsightFeedback.countDocuments({ userId: mine.user.id })).toBe(1);
    expect(await InsightFeedback.countDocuments({ userId: theirs.user.id })).toBe(0);
  });
});
