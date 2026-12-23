import { describe, it, expect } from 'vitest';
import { detect } from '../src/services/caseFiles/detectors/recurring.js';
import { bill, evidenceOf, levelOf, refund, run, tx, valueOf } from './caseFiles.helpers.js';

const DAYS = ['2026-05-05', '2026-06-05', '2026-07-05', '2026-08-05', '2026-09-05', '2026-10-05', '2026-11-05', '2026-12-05', '2027-01-05'];

// A monthly series ending on `last`, one amount per month.
function monthly(amounts, last = '2026-11-05', { category = 'Fun', note = 'StreamBox' } = {}) {
  const end = DAYS.indexOf(last) + 1;
  return amounts.map((cents, i) => tx(DAYS[end - amounts.length + i], category, cents, { note }));
}
const on = (dates, cents, note = 'Class') => dates.map((d) => tx(d, 'Fun', cents, { note }));
const flagged = (transactions, over = {}) => run(detect, { transactions, ...over });
const kinds = (transactions, over) => flagged(transactions, over).map((f) => f.kind);

const WEEKLY = ['2026-10-29', '2026-11-05', '2026-11-12', '2026-11-19'];

describe('recurring-price-up', () => {
  it('$100, $100, $100, $108 is flagged once, then quiet, then the new price is learned', () => {
    const [found, ...rest] = flagged(monthly([10000, 10000, 10000, 10800]));
    expect(rest).toEqual([]);
    expect(found).toMatchObject({ kind: 'recurring-price-up', severity: 'low', dismissible: true, excess: 800, margin: 500 });
    expect(found.values).toMatchObject({ name: 'StreamBox', before: '$100.00', now: '$108.00', cadence: 'monthly' });

    expect(kinds(monthly([10000, 10000, 10000, 10800, 10800], '2026-12-05'), { today: '2026-12-20' })).toEqual([]);

    const [learned] = flagged(monthly([10000, 10000, 10000, 10800, 10800, 10800], '2027-01-05'), { today: '2027-01-20' });
    expect(learned.kind).toBe('recurring-untracked');
    expect(learned.values.amount).toBe('$108.00');
  });

  it('needs 5% more', () => {
    expect(kinds(monthly([10000, 10000, 10000, 10499]))).not.toContain('recurring-price-up');
    expect(kinds(monthly([10000, 10000, 10000, 10500]))).toEqual(['recurring-price-up']);
  });

  it('and at least $1.00 more', () => {
    expect(kinds(monthly([1000, 1000, 1000, 1099]))).not.toContain('recurring-price-up');
    expect(kinds(monthly([1000, 1000, 1000, 1100]))).toEqual(['recurring-price-up']);
  });

  it('more than double is something else', () => {
    expect(kinds(monthly([10000, 10000, 10000, 20000]))).toEqual(['recurring-price-up']);
    expect(kinds(monthly([10000, 10000, 10000, 20001]))).toEqual([]);
  });

  it('needs 4 charges, the latest in the month looked at', () => {
    expect(kinds(monthly([10000, 10000, 10800]))).toEqual([]);
    expect(kinds(monthly([10000, 10000, 10000, 10800], '2026-10-05'), { today: '2026-11-04' })).toEqual([]);
  });

  it('shows the 3 earlier charges and the latest one', () => {
    const rows = evidenceOf(flagged(monthly([10000, 10000, 10000, 10800]))[0]);

    expect(rows.map((row) => row.value).join(' ')).toMatch(/\$100\.00.*\$100\.00.*\$100\.00.*\$108\.00/);
    expect(JSON.stringify(rows)).toContain('Aug 5, 2026');
    expect(JSON.stringify(rows)).toContain('Nov 5, 2026');
  });
});

describe('recurring-untracked', () => {
  it('3 steady monthly charges, with or without a note', () => {
    const [found] = flagged(monthly([10000, 10000, 10000]));
    expect(found).toMatchObject({ kind: 'recurring-untracked', severity: 'low', dismissible: true, excess: 10000, instance: 'series' });
    expect(found.values).toMatchObject({ name: 'StreamBox', amount: '$100.00', cadence: 'monthly' });
    expect(kinds(monthly([10000, 10000, 10000], '2026-11-05', { note: '' }))).toEqual(['recurring-untracked']);
    expect(kinds(monthly([10000, 10000]))).toEqual([]);
  });

  it('amounts that vary by 5% are not steady', () => {
    expect(kinds(monthly([10000, 10500, 10000, 10500, 10000]))).toEqual([]);
  });

  it('steady means within 2% of the median', () => {
    expect(kinds(monthly([10000, 10000, 10200]))).toEqual(['recurring-untracked']);
    expect(kinds(monthly([10000, 10000, 10201]))).toEqual([]);
  });

  it('a skipped month starts the count again', () => {
    expect(kinds(on(['2026-07-05', '2026-08-05', '2026-10-05', '2026-11-05'], 10000))).toEqual([]);
  });

  it('a same-day copy inside the series does not break it', () => {
    expect(kinds([...monthly([10000, 10000, 10000]), ...on(['2026-10-05'], 10000, 'StreamBox')])).toEqual(['recurring-untracked']);
  });

  it('weekly needs 4 charges and a note, so an ordinary weekly shop does not count', () => {
    expect(kinds(on(WEEKLY, 3000))).toEqual(['recurring-untracked']);
    expect(kinds(on(WEEKLY.slice(1), 3000))).toEqual([]);
    expect(kinds(on(WEEKLY, 3000, ''))).toEqual([]);
  });

  it('biweekly needs 3 charges and a note', () => {
    const biweekly = ['2026-10-20', '2026-11-03', '2026-11-17'];
    expect(flagged(on(biweekly, 3000))[0].values.cadence).toBe('biweekly');
    expect(kinds(on(biweekly, 3000, ''))).toEqual([]);
  });

  it('ends when the next charge is more than 10 days late', () => {
    const rows = () => monthly([10000, 10000, 10000], '2026-10-05'); // next expected Nov 5
    expect(kinds(rows(), { today: '2026-11-15' })).toEqual(['recurring-untracked']);
    expect(kinds(rows(), { today: '2026-11-16' })).toEqual([]);
  });

  it('a series on the 31st expects Mar 31 after Feb 28', () => {
    const rows = () => on(['2026-12-31', '2027-01-31', '2027-02-28'], 10000);
    expect(valueOf(flagged(rows(), { today: '2027-03-10' })[0], 'Next expected')).toBe('Mar 31, 2027');
    expect(kinds(rows(), { today: '2027-04-10' })).toEqual(['recurring-untracked']);
    expect(kinds(rows(), { today: '2027-04-11' })).toEqual([]);
  });

  it('is quiet when a bill has the same frequency and a similar amount', () => {
    const rows = () => monthly([10000, 10000, 10000]);
    expect(kinds(rows(), { bills: [bill('Other name', 11000, '2026-12-05')] })).toEqual([]);
    expect(kinds(rows(), { bills: [bill('Other name', 20000, '2026-12-05')] })).toEqual(['recurring-untracked']);
    expect(kinds(rows(), { bills: [bill('Other name', 10000, '2026-12-05', { frequency: 'weekly' })] })).toEqual(['recurring-untracked']);
  });

  it('leaves out bill payments, goal transfers and refunded charges', () => {
    expect(kinds(monthly([10000, 10000, 10000]), { bills: [bill('streambox', 50000, '2026-12-05')] })).toEqual([]);
    expect(kinds(monthly([10000, 10000, 10000]), { goals: [{ name: 'fun' }] })).toEqual([]);
    expect(kinds([...monthly([10000, 10000, 10000]), refund('2026-11-06', 'Fun', 10000)])).toEqual([]);
  });

  it('confidence follows the length of the run', () => {
    const level = (count) => levelOf(flagged(monthly(Array(count).fill(10000)))[0].confidence);
    expect([3, 4, 5, 6].map(level)).toEqual(['low', 'medium', 'medium', 'high']);
    expect(flagged(monthly(Array(5).fill(10000)))[0].confidence.basis).toBe('Based on 5 charges');
  });
});
