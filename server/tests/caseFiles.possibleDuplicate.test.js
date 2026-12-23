import { describe, it, expect } from 'vitest';
import { detect } from '../src/services/caseFiles/detectors/possibleDuplicate.js';
import { bill, history, refund, run, tx, valueOf } from './caseFiles.helpers.js';

const copies = (count, cents, note = 'Cinema', date = '2026-11-05', category = 'Fun') => Array.from({ length: count }, () => tx(date, category, cents, { note }));
const flagged = (transactions, over = {}) => run(detect, { transactions, ...over });

describe('possible-duplicate', () => {
  it('two $15.49 charges on one day', () => {
    const pair = copies(2, 1549);
    const [found, ...rest] = flagged(pair);

    expect(rest).toEqual([]);
    expect(found).toMatchObject({ kind: 'possible-duplicate', severity: 'medium', dismissible: true, excess: 1549 });
    expect(found.values).toMatchObject({ name: 'Cinema', amount: '$15.49', date: 'Nov 5, 2026' });
    expect(String(found.instance)).toBe(String(pair[1]._id)); // the copy created last
    expect(found.confidence).toEqual({ level: 'medium', basis: 'Same date, amount, category and note' });
  });

  it('small amounts never count: $10.00 is the limit', () => {
    expect(flagged(copies(2, 250, 'Bus fare'))).toEqual([]);
    expect(flagged(copies(2, 999))).toEqual([]);
    expect(flagged(copies(2, 1000))).toHaveLength(1);
  });

  it('without a note the limit is $50.00, and the category is used as the name', () => {
    expect(flagged(copies(2, 4999, ''))).toEqual([]);
    const [found] = flagged(copies(2, 5000, ''));
    expect(found.values.name).toBe('Fun');
  });

  it('capitals and spaces in the note do not matter; a different note, amount, date or category does', () => {
    const first = tx('2026-11-05', 'Fun', 2000, { note: 'City Cinema' });
    expect(flagged([first, tx('2026-11-05', 'fun', 2000, { note: '  city   cinema ' })])).toHaveLength(1);
    expect(flagged([first, tx('2026-11-05', 'Fun', 2000, { note: 'Bowling' })])).toEqual([]);
    expect(flagged([first, tx('2026-11-05', 'Fun', 2001, { note: 'City Cinema' })])).toEqual([]);
    expect(flagged([first, tx('2026-11-06', 'Fun', 2000, { note: 'City Cinema' })])).toEqual([]);
    expect(flagged([first, tx('2026-11-05', 'Gifts', 2000, { note: 'City Cinema' })])).toEqual([]);
  });

  it('a habit is not a mistake: an earlier day with the same repeat silences it', () => {
    expect(flagged([...copies(2, 1549, 'Cinema', '2026-09-05'), ...copies(2, 1549)])).toEqual([]);
    expect(flagged([...copies(1, 1549, 'Cinema', '2026-09-05'), ...copies(2, 1549)])).toHaveLength(1); // only once before
  });

  it('an earlier repeat that was refunded was a mistake, not a habit', () => {
    const september = [...copies(2, 1549, 'Cinema', '2026-09-05'), refund('2026-09-08', 'Fun', 1549)];
    expect(flagged([...september, ...copies(2, 1549)])).toHaveLength(1);
    // a real habit on another day still counts
    expect(flagged([...september, ...copies(2, 1549, 'Cinema', '2026-10-05'), ...copies(2, 1549)])).toEqual([]);
  });

  it('an earlier repeat that paid a bill says nothing about habits', () => {
    // the same name and amount normally match a bill in every month, so the mark is set by hand
    const input = history({ transactions: [...copies(2, 1549, 'Cinema', '2026-09-05'), ...copies(2, 1549)] });
    const september = input.expenses.filter((e) => e.month === '2026-09');
    expect(detect(input)).toEqual([]);
    september[0].isBill = true;
    expect(detect(input)).toHaveLength(1);
  });

  it('a refunded copy is already sorted out', () => {
    expect(flagged([...copies(2, 1549), refund('2026-11-08', 'Fun', 1549)])).toEqual([]);
  });

  it('two payments of one bill on the same day are normal', () => {
    expect(flagged(copies(2, 4500, 'Phone', '2026-11-05', 'Bills'))).toEqual([]);
    expect(flagged(copies(2, 4500, 'Phone', '2026-11-05', 'Home'), { bills: [bill('Phone', 4500, '2026-12-05')] })).toEqual([]);
  });

  it('three copies are one finding that says so', () => {
    const found = flagged(copies(3, 1549));

    expect(found).toHaveLength(1);
    expect(found[0].excess).toBe(3098); // the two extra copies
    expect(String(valueOf(found[0], 'Times recorded'))).toBe('3');
  });

  it('income, goal transfers, other months and future dates are left out', () => {
    expect(flagged([refund('2026-11-05', 'Fun', 1549), refund('2026-11-05', 'Fun', 1549)])).toEqual([]);
    expect(flagged(copies(2, 1549), { goals: [{ name: 'fun' }] })).toEqual([]);
    expect(flagged(copies(2, 1549, 'Cinema', '2026-10-05'))).toEqual([]);
    expect(flagged(copies(2, 1549, 'Cinema', '2026-11-21'), { today: '2026-11-20' })).toEqual([]);
  });
});
