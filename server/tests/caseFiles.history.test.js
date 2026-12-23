import { describe, it, expect } from 'vitest';
import { detect as categoryHigh } from '../src/services/caseFiles/detectors/categoryHigh.js';
import { detect as unusualCharge } from '../src/services/caseFiles/detectors/unusualCharge.js';
import { SIX_MONTHS, evidenceOf, refund, run, tracked, tx, valueOf } from './caseFiles.helpers.js';

// The cleaning rules (plan section 2), checked through what the user sees: a "Food is above
// your normal month" finding lists every baseline month with its total.

const months = (finding) => evidenceOf(finding).filter((row) => /^[A-Z][a-z]+ 20\d\d$/.test(row.label));
const foodMonths = (list, cents = 20000) => list.flatMap((m) => [...tracked(m), tx(`${m}-10`, 'Food', cents)]);

// The Food finding for a November with $500 of Food, after whatever history is passed in.
const november = (transactions, over = {}) =>
  run(categoryHigh, { transactions: [...transactions, tx('2026-11-05', 'Food', 50000)], ...over }).find((f) => f.values.category === 'Food');

describe('which months count', () => {
  it('uses the latest 6 tracked months, oldest first', () => {
    const found = november(foodMonths(['2026-03', '2026-04', ...SIX_MONTHS]));

    expect(months(found).map((row) => row.label)).toEqual(['May 2026', 'June 2026', 'July 2026', 'August 2026', 'September 2026', 'October 2026']);
  });

  it('a month without transactions is a gap, not a zero', () => {
    const found = november(foodMonths(['2026-06', '2026-07', '2026-09', '2026-10']));

    expect(months(found).map((row) => row.label)).toEqual(['June 2026', 'July 2026', 'September 2026', 'October 2026']);
    expect(valueOf(found, 'Typical month')).toBe('$200.00');
  });

  it('a month with only 2 transactions is not tracked', () => {
    const august = [tx('2026-08-01', 'Food', 100), tx('2026-08-02', 'Food', 100)];
    const found = november([...foodMonths(['2026-06', '2026-07', '2026-09', '2026-10']), ...august]);

    expect(months(found).map((row) => row.label)).not.toContain('August 2026');
  });

  it('goal transfers do not help a month reach 3 transactions', () => {
    const august = [tx('2026-08-01', 'Food', 100), tx('2026-08-02', 'Food', 100), tx('2026-08-03', 'Trip', 5000), refund('2026-08-04', 'Trip', 100)];
    const found = november([...foodMonths(['2026-06', '2026-07', '2026-09', '2026-10']), ...august], { goals: [{ name: 'Trip' }] });

    expect(months(found).map((row) => row.label)).not.toContain('August 2026');
  });

  it('the first month counts when it starts on day 3, not on day 4', () => {
    const start = (first) => ['A', 'B', 'C'].map((c) => tx(first, `Filler ${c}`, 100)).concat(tx('2026-07-10', 'Food', 20000));
    const later = foodMonths(['2026-08', '2026-09', '2026-10']);

    expect(months(november([...start('2026-07-03'), ...later])).map((row) => row.label)[0]).toBe('July 2026');
    expect(months(november([...start('2026-07-04'), ...later])).map((row) => row.label)[0]).toBe('August 2026');
  });

  it('crosses a year boundary', () => {
    const transactions = [...foodMonths(['2026-11', '2026-12', '2027-01']), tx('2027-02-05', 'Food', 50000)];
    const [found] = run(categoryHigh, { transactions, today: '2027-02-10' });

    expect(months(found).map((row) => row.label)).toEqual(['November 2026', 'December 2026', 'January 2027']);
  });

  it('a tracked month without the category is a real zero', () => {
    const found = november([...foodMonths(['2026-06', '2026-07', '2026-08', '2026-09']), ...tracked('2026-10')]);

    expect(valueOf(found, 'October 2026')).toBe('$0.00');
  });
});

describe('categories', () => {
  it('capitals are one category ("Café", "CAFÉ"), labelled with the most-used spelling this month', () => {
    const transactions = [
      ...SIX_MONTHS.flatMap((m) => [...tracked(m), tx(`${m}-10`, 'Café', 10000), tx(`${m}-11`, 'CAFÉ', 10000)]),
      tx('2026-11-02', 'CAFÉ', 20000),
      tx('2026-11-03', 'CAFÉ', 20000),
      tx('2026-11-04', 'Café', 20000),
    ];
    const found = run(categoryHigh, { transactions });

    expect(found).toHaveLength(1);
    expect(found[0].values.category).toBe('CAFÉ');
    expect(valueOf(found[0], 'Typical month')).toBe('$200.00');
    expect(valueOf(found[0], 'This month')).toBe('$600.00');
  });

  it('a tie between spellings goes to the lowest code point', () => {
    const transactions = [...foodMonths(SIX_MONTHS), tx('2026-11-02', 'food', 30000), tx('2026-11-03', 'Food', 30000)];

    expect(run(categoryHigh, { transactions })[0].values.category).toBe('Food');
  });

  it('two inner spaces make a separate category, as on the dashboard', () => {
    const transactions = [
      ...SIX_MONTHS.flatMap((m) => [...tracked(m), tx(`${m}-10`, 'Eating Out', 20000), tx(`${m}-11`, 'Eating  Out', 20000)]),
      tx('2026-11-02', 'Eating Out', 20000),
      tx('2026-11-03', 'Eating  Out', 50000),
    ];
    const found = run(categoryHigh, { transactions });

    expect(found.map((f) => f.values.category)).toEqual(['Eating  Out']);
    expect(valueOf(found[0], 'This month')).toBe('$500.00');
  });

  it('goal transfers in and out are never spending', () => {
    const transactions = [
      ...foodMonths(SIX_MONTHS),
      ...SIX_MONTHS.map((m) => tx(`${m}-12`, 'Trip', 1000)),
      tx('2026-11-02', 'TRIP', 90000),
      refund('2026-11-03', 'Trip', 500),
    ];

    expect(run(categoryHigh, { transactions, goals: [{ name: 'Trip' }] })).toEqual([]);
    expect(run(categoryHigh, { transactions })).toHaveLength(1); // the same data without the goal
  });

  it('income is never spending', () => {
    const transactions = [...foodMonths(SIX_MONTHS), refund('2026-11-03', 'Food', 90000)];

    expect(run(categoryHigh, { transactions })).toEqual([]);
  });
});

// A $200 normal month plus one $150 charge: flagged unless that charge counts as refunded.
describe('refunds', () => {
  const base = () => [...foodMonths(SIX_MONTHS), tx('2026-11-01', 'Food', 20000), tx('2026-11-02', 'Food', 15000)];
  const flagged = (extra) => run(categoryHigh, { transactions: [...base(), ...extra] }).length;

  it('is flagged without a refund', () => {
    expect(flagged([])).toBe(1);
  });

  it('counts from the same day on, ignoring capitals', () => {
    expect(flagged([refund('2026-11-02', 'food', 15000)])).toBe(0);
    expect(flagged([refund('2026-11-30', 'Food', 15000)])).toBe(0);
  });

  it('60 days after counts, 61 does not', () => {
    // An unusual charge needs 8 earlier charges, and refunded ones don't count. There are
    // exactly 8 here, one of them on Sep 2, so it shows only while that one is not refunded.
    const earlier = ['03', '04', '05', '06', '07', '08', '09'].map((d) => tx(`2026-10-${d}`, 'Tools', 2000));
    const found = (when) =>
      run(unusualCharge, { transactions: [tx('2026-09-02', 'Tools', 2100), ...earlier, tx('2026-11-05', 'Tools', 30000), refund(when, 'Tools', 2100)] });

    expect(found('2026-11-01')).toHaveLength(0); // 60 days
    expect(found('2026-11-02')).toHaveLength(1); // 61 days
  });

  it('one refund covers one charge, the latest before it', () => {
    const earlier = SIX_MONTHS.flatMap((m) => [tx(`${m}-01`, 'Tools', 2000), tx(`${m}-02`, 'Tools', 2000)]);
    const transactions = [...earlier, tx('2026-11-03', 'Tools', 30000), tx('2026-11-08', 'Tools', 30000), refund('2026-11-10', 'Tools', 30000)];
    const found = run(unusualCharge, { transactions });

    expect(found.map((f) => f.values.date)).toEqual(['Nov 3, 2026']);
  });

  it('a partial refund, another category or a refund before the charge changes nothing', () => {
    expect(flagged([refund('2026-11-05', 'Food', 14999)])).toBe(1);
    expect(flagged([refund('2026-11-05', 'Shopping', 15000)])).toBe(1);
    expect(flagged([refund('2026-11-01', 'Food', 15000)])).toBe(1);
  });
});
