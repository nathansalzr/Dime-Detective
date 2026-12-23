import { describe, it, expect } from 'vitest';
import { forecast } from '../src/services/caseFiles/forecast.js';
import { bill, evidenceOf, history, levelOf, refund, tracked, tx, valueOf } from './caseFiles.helpers.js';

// 7 months, because the first one starts on the 5th and so doesn't count: 6 baseline months.
const monthsBefore = (month, count = 7) =>
  Array.from({ length: count }, (_, i) => {
    const date = new Date(`${month}-01T00:00:00Z`);
    date.setUTCMonth(date.getUTCMonth() - count + i);
    return date.toISOString().slice(0, 7);
  });
const lastDay = (month) => String(new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).getUTCDate());

const RENT = 150000;
const on = (days, category, cents, over) => (month) => days.map((d) => tx(`${month}-${d}`, category, cents, over));
const food = on(['05', '12', '19', '26'], 'Food', 10000);
const rentOn = (d, category = 'Rent', over) => (month) => [tx(`${month}-${d ?? lastDay(month)}`, category, RENT, over)];

// `past` runs for every earlier month. This month has Food up to today, plus `now`.
function view(today, { past = [], now = [], bills = [], foodNow = true } = {}) {
  const month = today.slice(0, 7);
  const transactions = [
    ...monthsBefore(month).flatMap((m) => [food, ...past].flatMap((make) => make(m))),
    ...(foodNow ? food(month).filter((t) => t.date <= new Date(today)) : []),
    ...now,
  ];
  return forecast(history({ transactions, bills, today }));
}
const expected = (...args) => view(...args)?.expectedCents ?? null;

describe('forecast scenarios (plan section 10)', () => {
  it('1: rent on the last day, already recorded, seen on that day', () => {
    expect(expected('2026-11-30', { past: [rentOn()], now: [tx('2026-11-30', 'Rent', RENT)] })).toBeNull();
  });

  it('1b: the day before, rent not recorded yet', () => {
    expect(expected('2026-11-29', { past: [rentOn()] })).toBe(190000);
  });

  it('2: the last day of February', () => {
    expect(expected('2027-02-28', { past: [rentOn()], now: [tx('2027-02-28', 'Rent', RENT)] })).toBeNull();
  });

  it('2b: the day before the last day of February', () => {
    expect(expected('2027-02-27', { past: [rentOn()] })).toBe(190000);
  });

  const paidInApp = rentOn('28', 'Bills', { note: 'Rent' });

  it('3: rent paid through the app, bill renamed, still due', () => {
    expect(expected('2026-11-20', { past: [paidInApp], bills: [bill('Apartment', RENT, '2026-11-28')] })).toBe(190000);
  });

  it('4: the same history after moving out and deleting the bill', () => {
    expect(expected('2026-11-20', { past: [paidInApp] })).toBe(40000);
  });

  it('5: rent typed by hand, its bill not marked paid: counted once', () => {
    const now = [tx('2026-11-01', 'Rent', RENT)];
    expect(expected('2026-11-20', { past: [rentOn('01')], now, bills: [bill('Rent', RENT, '2026-11-01')] })).toBe(190000);
  });

  it('6: rent typed ahead for the 28th, with a bill due the 28th', () => {
    const now = [tx('2026-11-28', 'Rent', RENT)];
    expect(expected('2026-11-20', { past: [rentOn('28')], now, bills: [bill('Rent', RENT, '2026-11-28')] })).toBe(190000);
  });

  it('7: rent typed two days earlier than usual', () => {
    expect(expected('2026-11-04', { past: [rentOn('05')], now: [tx('2026-11-03', 'Rent', RENT)] })).toBe(190000);
  });

  it('8: a one-off trip dated later this month', () => {
    expect(expected('2026-11-06', { now: [tx('2026-11-25', 'Trip', RENT)] })).toBe(190000);
  });

  it('9: fuel in "Gas" and a separate bill named "Gas"', () => {
    const now = [tx('2026-11-03', 'Gas', 5000), tx('2026-11-10', 'Gas', 5000)];
    expect(expected('2026-11-11', { past: [on(['03', '10', '17', '24'], 'Gas', 5000)], now, bills: [bill('Gas', 4000, '2026-11-20')] })).toBe(64000);
  });

  it('10: rent typed by hand before, paid through a bill this month', () => {
    const now = [tx('2026-11-01', 'Bills', RENT, { note: 'Rent' })];
    const paid = bill('Rent', RENT, '2026-12-01', { lastPaidDate: new Date('2026-11-01T00:00:00Z') });
    expect(expected('2026-11-20', { past: [rentOn('01')], now, bills: [paid] })).toBe(190000);
  });

  it('11: rent typed by hand, plus a bill of the same amount under another name', () => {
    expect(expected('2026-11-20', { past: [rentOn('28')], bills: [bill('Apartment', RENT, '2026-11-28')] })).toBeNull();
  });

  it('12: rent usually on the 1st, nothing this month', () => {
    expect(expected('2026-11-20', { past: [rentOn('01')] })).toBeNull();
  });

  it('13: rent and small things in one category', () => {
    const past = [rentOn('05', 'Home', { note: 'rent' }), on(['02', '09', '16', '23'], 'Home', 3000)];
    const now = [tx('2026-11-03', 'Home', RENT, { note: 'rent' }), tx('2026-11-02', 'Home', 3000)];
    expect(expected('2026-11-04', { past, now })).toBe(202000);
  });
});

describe('a payment typed by hand settles its bill (review C1)', () => {
  const rentBill = (due) => [bill('Rent', RENT, due)];

  it('rent typed 9 days before the bill is due is counted once', () => {
    const now = [tx('2026-11-19', 'Rent', RENT)];
    expect(expected('2026-11-20', { past: [rentOn('19')], now, bills: rentBill('2026-11-28') })).toBe(190000);
  });

  it('rent typed 10 days late is counted once', () => {
    const now = [tx('2026-11-15', 'Rent', RENT)];
    expect(expected('2026-11-20', { past: [rentOn('15')], now, bills: rentBill('2026-11-05') })).toBe(190000);
  });

  it("a different amount still settles it when the note is the bill's name", () => {
    const electric = (d, cents) => tx(d, 'Home', cents, { note: 'Electric' });
    const past = [(month) => [electric(`${month}-18`, 7200)]];
    expect(expected('2026-11-20', { past, now: [electric('2026-11-18', 9500)], bills: [bill('Electric', 7200, '2026-11-18')] })).toBe(49500);
  });
});

describe('large and small charges in one category (review C2)', () => {
  it('two small charges do not stand in for the rent that is still to come', () => {
    const past = [rentOn('28', 'Home'), on(['10'], 'Home', 3000)];
    const now = [tx('2026-11-10', 'Home', 3000), tx('2026-11-12', 'Home', 2500)];
    expect(expected('2026-11-20', { past, now })).toBe(193000);
  });

  it('the usual number of charges is enough from half the usual amount', () => {
    const past = [on(['06', '16'], 'Home', 10000)]; // $200 a month
    const now = (cents) => [tx('2026-11-06', 'Home', 5000), tx('2026-11-16', 'Home', cents)];
    expect(expected('2026-11-16', { past, now: now(5000) })).toBe(50000); // $400 of Food and these $100
    expect(expected('2026-11-16', { past, now: now(4999) })).toBe(60000); // $99.99, so $100.01 is still to come
  });
});

// $1,500 of rent and one $30 charge a month, both in "Home" without a note.
describe('a large charge missing from a category that has small ones', () => {
  const home = (rentDay) => [rentOn(rentDay, 'Home'), on(['10'], 'Home', 3000)];
  const small = () => [tx('2026-11-10', 'Home', 3000), tx('2026-11-11', 'Home', 2500)];

  it('is null when the rent may have stopped: more than 10 days past its usual day', () => {
    expect(expected('2026-11-11', { past: home('01'), now: small() })).not.toBeNull();
    expect(expected('2026-11-12', { past: home('01'), now: small() })).toBeNull();
  });

  it('is null when a bill of the same amount under another name is still due', () => {
    const over = { past: home('28'), now: small() };
    expect(expected('2026-11-20', { ...over, bills: [bill('Apartment', RENT, '2026-11-28')] })).toBeNull();
    expect(expected('2026-11-20', { ...over, bills: [bill('Apartment', 90000, '2026-11-28')] })).toBe(283000); // clearly another cost
  });

  it('is not missing once half the usual amount is recorded', () => {
    const now = (cents) => [tx('2026-11-10', 'Home', 3000), tx('2026-11-11', 'Home', cents)];
    expect(expected('2026-11-20', { past: home('01'), now: now(73500) })).toBe(116500); // half of $1,530
    expect(expected('2026-11-20', { past: home('01'), now: now(73499) })).toBeNull();
  });
});

// Three baseline months whose Food after the 10th was `rests`; $600 recorded this month so far.
function simple(rests, { recorded = 60000, bills = [], today = '2026-11-10', extra = [] } = {}) {
  const months = ['2026-08', '2026-09', '2026-10'].slice(-rests.length);
  const transactions = [
    ...months.flatMap((m, i) => [...['01', '02', '03', '04'].map((d) => tx(`${m}-${d}`, 'Food', 5000)), tx(`${m}-20`, 'Food', rests[i])]),
    tx('2026-11-02', 'Food', recorded),
    ...extra,
  ];
  return forecast(history({ transactions, bills, today }));
}

describe('forecast', () => {
  it('the worked example: $1,020, between $980 and $1,180', () => {
    const result = simple([30000, 34000, 50000], { bills: [bill('Phone', 8000, '2026-11-20')] });

    expect(result).toMatchObject({ expectedCents: 102000, lowCents: 98000, highCents: 118000 });
    expect(valueOf(result, 'Recorded so far')).toBe('$600.00');
    expect(valueOf(result, 'Usually still to come')).toBe('$340.00');
    expect(valueOf(result, 'Bills still due')).toBe('$80.00');
    expect(valueOf(result, 'Usual month')).toBe('$540.00');
    expect(result.method).toMatch(/The real total can fall outside this range\.$/);
    expect(result.confidence).toEqual({ level: 'low', basis: 'Based on 3 months' });
  });

  it('the range is at least 10% of what is still to come, on both sides', () => {
    expect(simple([30000, 30000, 30000])).toMatchObject({ expectedCents: 90000, lowCents: 87000, highCents: 93000 });
  });

  it('is null for a past month, a future month and fewer than 3 baseline months', () => {
    const transactions = [...monthsBefore('2026-11').flatMap(food), ...food('2026-11').filter((t) => t.date <= new Date('2026-11-20'))];
    const seen = (month) => forecast(history({ transactions, month, today: '2026-11-20' }));

    expect(seen('2026-11')).not.toBeNull();
    expect(seen('2026-10')).toBeNull();
    expect(seen('2026-12')).toBeNull();
    expect(simple([30000, 34000])).toBeNull();
  });

  it('counts every date a weekly bill still has this month', () => {
    const result = simple([30000, 30000, 30000], { bills: [bill('Cleaner', 1000, '2026-11-11', { frequency: 'weekly' })] });

    expect(valueOf(result, 'Bills still due')).toBe('$30.00'); // 11, 18, 25
    expect(result.expectedCents).toBe(93000);
  });

  // $300 is always still to come here, so only the bill changes between these.
  const stillDue = (one, paid) =>
    valueOf(simple([30000, 30000, 30000], { bills: [one], extra: paid.map((d) => tx(d, 'Bills', one.amountCents, { note: one.name })) }), 'Bills still due');

  it.each([
    ['monthly', '2026-11-20', '2026-11-06', '2026-11-05'],
    ['biweekly', '2026-11-20', '2026-11-13', '2026-11-12'],
    ['weekly', '2026-11-28', '2026-11-25', '2026-11-24'],
  ])('a %s bill due %s is settled by a payment on %s, not on %s: half a cycle early', (frequency, due, inside, outside) => {
    const phone = bill('Phone', 4000, due, { frequency });
    expect(stillDue(phone, [inside])).toBeUndefined();
    expect(stillDue(phone, [outside])).toBe('$40.00');
  });

  it('a late payment settles it, however late in the month', () => {
    for (const paid of ['2026-11-10', '2026-11-17', '2026-11-28']) expect(stillDue(bill('Phone', 4000, '2026-11-02'), [paid])).toBeUndefined();
  });

  // payments are [day, cents], all with the note "Phone"
  const phonesDue = (bills, ...payments) =>
    valueOf(simple([30000, 30000, 30000], { bills, extra: payments.map(([d, cents]) => tx(d, 'Bills', cents, { note: 'Phone' })) }), 'Bills still due');

  it('part payments add up, and half the bill is enough', () => {
    const phone = [bill('Phone', 4000, '2026-11-12')];
    expect(phonesDue(phone, ['2026-11-09', 1999])).toBe('$40.00');
    expect(phonesDue(phone, ['2026-11-09', 2000])).toBeUndefined();
    expect(phonesDue(phone, ['2026-11-08', 1000], ['2026-11-09', 1000])).toBeUndefined();
  });

  it('two bills with one name: a payment goes to the similar amount first, then to the closest date', () => {
    const [small, large] = [bill('Phone', 4000, '2026-11-12'), bill('Phone', 9000, '2026-11-20')];
    expect(phonesDue([small, large], ['2026-11-12', 9000])).toBe('$40.00');
    expect(phonesDue([small, large], ['2026-11-20', 4000])).toBe('$90.00');
    expect(phonesDue([small, large], ['2026-11-12', 9000], ['2026-11-12', 4000])).toBeUndefined();

    const alike = bill('Phone', 4100, '2026-11-25');
    expect(phonesDue([small, alike], ['2026-11-24', 4000])).toBe('$40.00');
    expect(phonesDue([small, alike], ['2026-11-13', 4000])).toBe('$41.00');
  });

  it('a payment from before the bill was last marked paid belongs to the earlier cycle', () => {
    const paidOn = (date) => bill('Phone', 4000, '2026-11-20', { lastPaidDate: new Date(`${date}T00:00:00Z`) });
    expect(stillDue(paidOn('2026-11-08'), ['2026-11-08'])).toBe('$40.00');
    expect(stillDue(paidOn('2026-11-07'), ['2026-11-08'])).toBeUndefined();
  });

  it('one payment settles one due date', () => {
    // 7 days from both the 6th and the 20th
    const cleaner = bill('Cleaner', 4000, '2026-11-06', { frequency: 'biweekly' });
    expect(stillDue(cleaner, ['2026-11-13'])).toBe('$40.00');
    expect(stillDue(cleaner, ['2026-11-13', '2026-11-20'])).toBeUndefined();
  });

  it('a bill really due on the 31st is expected on Mar 31 after Feb 28', () => {
    // Mar 15 is 16 days before the 31st, too early to settle it, but 13 before the 28th.
    const transactions = [
      ...monthsBefore('2027-03').flatMap(food),
      ...food('2027-03').filter((t) => t.date <= new Date('2027-03-17')),
      tx('2027-03-15', 'Bills', 4000, { note: 'Phone' }),
    ];
    const seen = (dueDay) => forecast(history({ transactions, bills: [bill('Phone', 4000, '2027-02-28', { dueDay })], today: '2027-03-17' }));
    expect(valueOf(seen(31), 'Bills still due')).toBe('$40.00');
    expect(valueOf(seen(28), 'Bills still due')).toBeUndefined();
  });

  it('something may have stopped once it is more than 10 days past its latest day ever', () => {
    expect(expected('2026-11-15', { past: [rentOn('05')] })).toBe(190000);
    expect(expected('2026-11-16', { past: [rentOn('05')] })).toBeNull();
  });

  it('spending on the 31st is not expected in a month of 30 days', () => {
    const extra = [tx('2026-08-31', 'Food', 20000), tx('2026-10-31', 'Food', 20000)];
    expect(simple([30000, 30000, 30000], { extra })).toMatchObject({ expectedCents: 90000, highCents: 93000 });
  });

  it('is null when nothing is still to come, because the range would have no width', () => {
    expect(view('2026-11-29')).toBeNull(); // all of November's Food is recorded
    expect(view('2026-11-25')).toMatchObject({ expectedCents: 40000, lowCents: 39000, highCents: 41000 });
  });

  it('a bill overdue from last month adds only this month', () => {
    const result = simple([30000, 30000, 30000], { bills: [bill('Phone', 4000, '2026-10-25')] });

    expect(valueOf(result, 'Bills still due')).toBe('$40.00');
  });

  it('a bill on the 31st lands on the last day of a short month', () => {
    const result = simple([30000, 30000, 30000], { bills: [bill('Phone', 4000, '2026-10-31')] });

    expect(valueOf(result, 'Bills still due')).toBe('$40.00');
  });

  it('is null when the range is wider than the total itself', () => {
    // expected 20000, low 19000, high 10000 + x: x = 29000 is exactly as wide as the total
    expect(simple([10000, 10000, 29000], { recorded: 10000 })).toMatchObject({ expectedCents: 20000, lowCents: 19000, highCents: 39000 });
    expect(simple([10000, 10000, 29001], { recorded: 10000 })).toBeNull();
  });

  it('money already dated later this month is not predicted again', () => {
    const result = simple([30000, 30000, 30000], { extra: [tx('2026-11-20', 'Food', 10000)] });

    expect(result.expectedCents).toBe(90000);
    expect(valueOf(result, 'Recorded so far')).toBe('$600.00');
    expect(valueOf(result, 'Dated later this month')).toBe('$100.00');
    expect(valueOf(result, 'Usually still to come')).toBe('$200.00');
  });

  it('a refunded charge in the past is not expected again', () => {
    const extra = [tx('2026-10-21', 'Food', 90000), refund('2026-10-22', 'Food', 90000)];

    expect(simple([30000, 30000, 30000], { extra })).toMatchObject({ expectedCents: 90000, highCents: 93000 });
  });

  it('confidence follows the number of months, but is never high', () => {
    const steady = view('2026-11-20');
    expect(levelOf(steady.confidence)).toBe('medium');
    expect(evidenceOf(steady).map((row) => row.label)).toEqual(['Recorded so far', 'Usually still to come', 'Usual month']);
    // a category seen only this month doesn't add anything still to come
    expect(view('2026-11-20', { now: tracked('2026-11') }).expectedCents).toBe(40300);
  });
});
