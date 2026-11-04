import { describe, it, expect } from 'vitest';
import { nextDueDate } from '../src/services/recurrence.js';

const day = (text) => new Date(`${text}T00:00:00Z`);
const next = (text, frequency) => nextDueDate(day(text), frequency).toISOString().slice(0, 10);

describe('nextDueDate (T29)', () => {
  it('weekly adds 7 days', () => {
    expect(next('2026-01-15', 'weekly')).toBe('2026-01-22');
    expect(next('2026-12-28', 'weekly')).toBe('2027-01-04'); // crosses the year
  });

  it('biweekly adds 14 days', () => {
    expect(next('2026-01-15', 'biweekly')).toBe('2026-01-29');
    expect(next('2026-02-20', 'biweekly')).toBe('2026-03-06'); // crosses the month
  });

  it('monthly keeps the same day of the month', () => {
    expect(next('2026-01-15', 'monthly')).toBe('2026-02-15');
    expect(next('2026-12-15', 'monthly')).toBe('2027-01-15'); // crosses the year
  });

  it('monthly uses the last day when the next month is shorter', () => {
    expect(next('2026-01-31', 'monthly')).toBe('2026-02-28');
    expect(next('2026-03-31', 'monthly')).toBe('2026-04-30');
    expect(next('2026-05-31', 'monthly')).toBe('2026-06-30');
  });

  it('monthly handles leap years', () => {
    expect(next('2028-01-31', 'monthly')).toBe('2028-02-29'); // 2028 is a leap year
    expect(next('2028-02-29', 'monthly')).toBe('2028-03-29');
    expect(next('2027-01-31', 'monthly')).toBe('2027-02-28'); // 2027 is not
  });

  it('monthly goes back to the real due day after a short month', () => {
    expect(nextDueDate(day('2026-02-28'), 'monthly', 31).toISOString().slice(0, 10)).toBe('2026-03-31');
    expect(nextDueDate(day('2028-02-29'), 'monthly', 30).toISOString().slice(0, 10)).toBe('2028-03-30');
  });

  it('a bill due the 31st stays on the 31st (or the last day) over many months', () => {
    let date = day('2027-01-31');
    const seen = [];
    for (let i = 0; i < 6; i++) {
      date = nextDueDate(date, 'monthly', 31);
      seen.push(date.toISOString().slice(0, 10));
    }
    expect(seen).toEqual(['2027-02-28', '2027-03-31', '2027-04-30', '2027-05-31', '2027-06-30', '2027-07-31']);
  });

  it('does not change the date that was passed in', () => {
    const original = day('2026-01-31');
    nextDueDate(original, 'monthly');
    expect(original.toISOString().slice(0, 10)).toBe('2026-01-31');
  });

  it('throws on an unknown frequency', () => {
    expect(() => nextDueDate(day('2026-01-01'), 'yearly')).toThrow(/frequency/);
  });
});
