import { describe, it, expect } from 'vitest';
import { detect } from '../src/services/caseFiles/detectors/billUpcoming.js';
import { bill, evidenceOf, history } from './caseFiles.helpers.js';

const due = (dueDate, over) => detect(history({ bills: [bill('Phone', 4500, dueDate, over)], today: '2026-11-20' }));

describe('bill-upcoming', () => {
  it.each([
    ['2026-11-20', 'medium', false],
    ['2026-11-22', 'medium', false],
    ['2026-11-23', 'low', true],
    ['2026-11-27', 'low', true],
  ])('due %s is %s (dismissible: %s)', (date, severity, dismissible) => {
    expect(due(date)).toMatchObject([{ kind: 'bill-upcoming', severity, dismissible, instance: date }]);
  });

  it('is quiet 8 days ahead, and leaves overdue bills to the overdue rule', () => {
    expect(due('2026-11-28')).toEqual([]);
    expect(due('2026-11-19')).toEqual([]);
  });

  it('weekly bills only show from 2 days before', () => {
    expect(due('2026-11-22', { frequency: 'weekly' })).toHaveLength(1);
    expect(due('2026-11-23', { frequency: 'weekly' })).toEqual([]);
  });

  it('uses today, whatever month is looked at', () => {
    const bills = [bill('Phone', 4500, '2026-11-22')];
    expect(detect(history({ bills, today: '2026-11-20', month: '2026-08' }))).toHaveLength(1);
  });

  it('says what is on the Bills page', () => {
    const [found] = due('2026-11-23', { lastPaidDate: new Date('2026-10-23T00:00:00Z') });

    expect(found.values).toMatchObject({ bill: 'Phone', amount: '$45.00' });
    expect(found.values.due).toContain('Nov 23');
    expect(found.confidence).toEqual({ level: 'certain', basis: 'From your Bills page' });
    expect(evidenceOf(found)).toHaveLength(4);
    expect(JSON.stringify(evidenceOf(found))).toContain('Oct 23, 2026');
    expect(evidenceOf(due('2026-11-23')[0])).toHaveLength(3); // never paid: no row
  });
});
