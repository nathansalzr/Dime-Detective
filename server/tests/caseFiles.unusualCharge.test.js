import { describe, it, expect } from 'vitest';
import { detect } from '../src/services/caseFiles/detectors/unusualCharge.js';
import { SIX_MONTHS, bill, labels, levelOf, refund, run, tx, valueOf } from './caseFiles.helpers.js';

// `count` earlier $20.00 charges, on different days before November.
const earlier = (count, category = 'Tools') =>
  Array.from({ length: count }, (_, i) => tx(`${SIX_MONTHS[i % 6]}-${String(1 + Math.floor(i / 6)).padStart(2, '0')}`, category, 2000));

const flagged = (rows, over = {}) => run(detect, { transactions: rows, ...over });

describe('unusual-charge', () => {
  it('the worked example: flagged from $70.00, not at $69.99', () => {
    expect(flagged([...earlier(10), tx('2026-11-05', 'Tools', 6999)])).toEqual([]);
    const charge = tx('2026-11-05', 'Tools', 7000);
    const [found] = flagged([...earlier(10), charge]);

    expect(found).toMatchObject({ kind: 'unusual-charge', severity: 'medium', dismissible: true, excess: 5000, margin: 5000 });
    expect(found.values).toMatchObject({ category: 'Tools', amount: '$70.00', typical: '$20.00', date: 'Nov 5, 2026' });
    expect(String(found.instance)).toBe(String(charge._id));
  });

  it('needs 8 earlier charges', () => {
    expect(flagged([...earlier(7), tx('2026-11-05', 'Tools', 50000)])).toEqual([]);
    expect(flagged([...earlier(8), tx('2026-11-05', 'Tools', 50000)])).toHaveLength(1);
  });

  it('charges on the same day are not "earlier"', () => {
    expect(flagged([...earlier(7), tx('2026-11-05', 'Tools', 2000), tx('2026-11-05', 'Tools', 50000)])).toEqual([]);
  });

  it('identical copies on one day count once', () => {
    const copy = tx('2026-05-01', 'Tools', 2000); // earlier(7) already has this one
    expect(flagged([...earlier(7), copy, tx('2026-11-05', 'Tools', 50000)])).toEqual([]);
  });

  it('must be larger than every earlier charge', () => {
    const rows = [...earlier(10), tx('2026-10-20', 'Tools', 8000)];
    expect(flagged([...rows, tx('2026-11-05', 'Tools', 8000)])).toEqual([]);
    expect(flagged([...rows, tx('2026-11-05', 'Tools', 8001)])).toHaveLength(1);
  });

  it('a charge dated after today waits', () => {
    const rows = [...earlier(10), tx('2026-11-21', 'Tools', 50000)];
    expect(flagged(rows, { today: '2026-11-20' })).toEqual([]);
    expect(flagged(rows, { today: '2026-11-21' })).toHaveLength(1);
  });

  it('leaves out refunded charges, goal transfers and the "bills" category', () => {
    expect(flagged([...earlier(10), tx('2026-11-05', 'Tools', 50000), refund('2026-11-09', 'Tools', 50000)])).toEqual([]);
    expect(flagged([...earlier(10, 'Trip'), tx('2026-11-05', 'Trip', 50000)], { goals: [{ name: 'trip' }] })).toEqual([]);
    expect(flagged([...earlier(10, 'Bills'), tx('2026-11-05', 'Bills', 50000)])).toEqual([]);
  });

  it('leaves out a payment whose note is a bill name', () => {
    const rows = [...earlier(10), tx('2026-11-05', 'Tools', 50000, { note: ' Car  Insurance ' })];
    expect(flagged(rows, { bills: [bill('car insurance', 50000, '2026-12-05')] })).toEqual([]);
    expect(flagged(rows)).toHaveLength(1);
  });

  it('shows what it was compared with', () => {
    const [found] = flagged([...earlier(10), tx('2026-10-20', 'Tools', 8000), tx('2026-11-05', 'Tools', 38900, { note: 'Drill' })]);

    expect(labels(found)).toHaveLength(6);
    expect(valueOf(found, 'Date')).toBe('Nov 5, 2026');
    expect(valueOf(found, 'Note')).toBe('Drill');
    expect(valueOf(found, 'Amount')).toBe('$389.00');
    expect(valueOf(found, 'Typical charge')).toBe('$20.00');
    expect(valueOf(found, 'Largest earlier charge')).toBe('$80.00');
    expect(String(valueOf(found, 'Charges compared'))).toBe('11');
    expect(labels(flagged([...earlier(10), tx('2026-11-05', 'Tools', 38900)])[0])).toHaveLength(5); // no note, no row
  });

  it('confidence follows the number of earlier charges', () => {
    const level = (count) => levelOf(flagged([...earlier(count), tx('2026-11-05', 'Tools', 50000)])[0].confidence);
    expect([8, 14, 15, 29, 30].map(level)).toEqual(['low', 'low', 'medium', 'medium', 'high']);
    expect(flagged([...earlier(24), tx('2026-11-05', 'Tools', 50000)])[0].confidence.basis).toBe('Based on 24 earlier charges');
  });
});
