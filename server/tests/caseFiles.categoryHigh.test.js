import { describe, it, expect } from 'vitest';
import { detect } from '../src/services/caseFiles/detectors/categoryHigh.js';
import { SIX_MONTHS, bill, labels, levelOf, refund, run, tracked, tx, valueOf } from './caseFiles.helpers.js';

const NORMAL = [20000, 21000, 19000, 20000, 20500, 19500];
const past = (totals = NORMAL, category = 'Food') =>
  SIX_MONTHS.slice(-totals.length).flatMap((m, i) => [...tracked(m), ...(totals[i] ? [tx(`${m}-10`, category, totals[i])] : [])]);

const flagged = (totals, now, over = {}) => run(detect, { transactions: [...past(totals), tx('2026-11-05', 'Food', now)], ...over });

describe('category-high', () => {
  it('the worked example: flagged from $260.00, not at $259.99', () => {
    expect(flagged(NORMAL, 25999)).toEqual([]);
    const [found] = flagged(NORMAL, 26000);

    expect(found).toMatchObject({ kind: 'category-high', severity: 'medium', dismissible: true, excess: 6000, margin: 6000 });
    expect(found.values).toMatchObject({ category: 'Food', actual: '$260.00', typical: '$200.00', month: 'November 2026' });
  });

  it('six identical months give the same limit', () => {
    expect(flagged(Array(6).fill(20000), 25999)).toEqual([]);
    expect(flagged(Array(6).fill(20000), 26000)).toHaveLength(1);
  });

  it('small categories need at least $25.00 more', () => {
    expect(flagged(Array(6).fill(2000), 4499)).toEqual([]);
    expect(flagged(Array(6).fill(2000), 4500)).toHaveLength(1);
  });

  it('needs 3 baseline months', () => {
    expect(flagged([20000, 20000], 90000)).toEqual([]);
    expect(flagged([20000, 20000, 20000], 90000)).toHaveLength(1);
  });

  it('needs spending in more than half of the baseline months', () => {
    expect(flagged([0, 0, 0, 20000, 20000, 20000], 90000)).toEqual([]);
    expect(flagged([0, 0, 20000, 20000, 20000, 20000], 90000)).toHaveLength(1);
    expect(flagged([0, 0, 20000, 20000, 20000], 90000)).toHaveLength(1);
  });

  it('an unfinished month is flagged only once it really is above a full normal month', () => {
    expect(flagged(NORMAL, 15000, { today: '2026-11-05' })).toEqual([]);
    expect(flagged(NORMAL, 26000, { today: '2026-11-05' })).toHaveLength(1);
  });

  it('counts a charge dated later this month, like the dashboard', () => {
    const transactions = [...past(), tx('2026-11-28', 'Food', 26000)];

    expect(run(detect, { transactions, today: '2026-11-10' })).toHaveLength(1);
  });

  it('a refunded spike is not flagged', () => {
    const transactions = [...past(), tx('2026-11-03', 'Food', 20000), tx('2026-11-05', 'Food', 40000), refund('2026-11-08', 'Food', 40000)];

    expect(run(detect, { transactions })).toEqual([]);
  });

  it('with a small refund, the rest must pass the same limit, and the figures stay the dashboard ones', () => {
    const with10Back = (rest) => [...past(), tx('2026-11-03', 'Food', rest), tx('2026-11-05', 'Food', 1000), refund('2026-11-08', 'Food', 1000)];

    expect(run(detect, { transactions: with10Back(25999) })).toEqual([]);
    const [found] = run(detect, { transactions: with10Back(26000) });
    expect(found.values.actual).toBe('$270.00');
    expect(labels(found)).toContain('Refunded this month');
  });

  it('leaves out the "bills" category, whatever its capitals', () => {
    const transactions = [...past(NORMAL, 'Bills'), tx('2026-11-03', 'bills', 90000)];

    expect(run(detect, { transactions })).toEqual([]);
  });

  it('a bill paid twice in one month is not flagged', () => {
    const transactions = [...past(Array(6).fill(20000), 'Water'), tx('2026-11-01', 'Water', 20000), tx('2026-11-30', 'Water', 20000)];

    expect(run(detect, { transactions, today: '2026-11-30', bills: [bill('Water', 20000, '2026-12-30')] })).toEqual([]);
    expect(run(detect, { transactions, today: '2026-11-30' })).toHaveLength(1); // same data, no bill
  });

  it('a busy category named like a bill is still checked', () => {
    const fuel = SIX_MONTHS.flatMap((m) => [...tracked(m), ...['03', '10', '17', '24'].map((d) => tx(`${m}-${d}`, 'Gas', 5000))]);
    const transactions = [...fuel, ...['01', '05', '09', '13'].map((d) => tx(`2026-11-${d}`, 'Gas', 9000))];

    expect(run(detect, { transactions, bills: [bill('Gas', 4000, '2026-11-20')] })).toHaveLength(1);
  });

  it('shows every baseline month, the typical month, this month and the limit, in that order', () => {
    const [found] = flagged(NORMAL, 31000);

    expect(labels(found)).toEqual([
      'May 2026', 'June 2026', 'July 2026', 'August 2026', 'September 2026', 'October 2026',
      'Typical month', 'This month', 'Flagged from',
    ]);
    expect(valueOf(found, 'May 2026')).toBe('$200.00');
    expect(valueOf(found, 'June 2026')).toBe('$210.00');
    expect(valueOf(found, 'Typical month')).toBe('$200.00');
    expect(valueOf(found, 'This month')).toBe('$310.00');
    expect(valueOf(found, 'Flagged from')).toBe('$260.00');
  });

  it('confidence follows the number of months, one level lower for noisy history', () => {
    expect(flagged(NORMAL, 31000)[0].confidence).toEqual({ level: 'high', basis: 'Based on 6 months' });
    expect(levelOf(flagged([20000, 20000, 20000], 31000)[0].confidence)).toBe('low');
    // median 20000, MAD 10000: spread 14826 is over half the median
    expect(levelOf(flagged([10000, 30000, 10000, 30000, 20000, 20000], 90000)[0].confidence)).toBe('medium');
  });
});
