import { describe, it, expect } from 'vitest';
import { checkText, tell, templateNarrator } from '../src/services/caseFiles/narrator.js';
import { detect as billUpcoming } from '../src/services/caseFiles/detectors/billUpcoming.js';
import { detect as categoryHigh } from '../src/services/caseFiles/detectors/categoryHigh.js';
import { detect as possibleDuplicate } from '../src/services/caseFiles/detectors/possibleDuplicate.js';
import { detect as recurring } from '../src/services/caseFiles/detectors/recurring.js';
import { detect as unusualCharge } from '../src/services/caseFiles/detectors/unusualCharge.js';
import { SIX_MONTHS, bill, run, tracked, tx } from './caseFiles.helpers.js';

// Every value is different, so a figure in the wrong place can't go unnoticed.
const SENTENCES = [
  ['bill-upcoming', { bill: 'Phone', amount: '$45.00', due: 'Nov 23, 2026' }, 'Phone is due soon', 'Phone ($45.00) is due Nov 23, 2026.'],
  [
    'category-high',
    { category: 'Food', actual: '$310.00', typical: '$200.00', month: 'November 2026' },
    'Food is above your normal month',
    '$310.00 is recorded for Food in November 2026. A typical month is $200.00.',
  ],
  [
    'unusual-charge',
    { category: 'Tools', amount: '$389.00', typical: '$20.00', date: 'Nov 5, 2026' },
    'Unusually large Tools charge',
    '$389.00 on Nov 5, 2026 is well above your typical Tools charge of $20.00.',
  ],
  [
    'possible-duplicate',
    { name: 'Cinema', amount: '$15.49', date: 'Nov 5, 2026' },
    'Possible repeat: Cinema',
    'Cinema for $15.49 is recorded more than once on Nov 5, 2026. It may be a repeat.',
  ],
  [
    'recurring-price-up',
    { name: 'StreamBox', before: '$15.99', now: '$18.99', cadence: 'monthly' },
    'StreamBox went up',
    'Your monthly StreamBox charge went from $15.99 to $18.99.',
  ],
  [
    'recurring-untracked',
    { name: 'City Gym', amount: '$35.00', cadence: 'monthly', expected: 'Dec 1, 2026' },
    'City Gym looks recurring',
    'City Gym looks like a monthly charge of about $35.00. It is not on your Bills page.',
  ],
  [
    'month-forecast',
    { expected: '$1,020.00', low: '$980.00', high: '$1,180.00', month: 'November 2026' },
    'Where this month may end',
    'Your past months would put November 2026 between $980.00 and $1,180.00, with $1,020.00 in the middle.',
  ],
];

describe('templates', () => {
  it.each(SENTENCES)('%s: passes checkText and puts each figure in the right place', (kind, values, title, summary) => {
    expect(checkText(kind, templateNarrator.narrate(kind))).toEqual([]);
    expect(tell({ kind, values })).toEqual({ title, summary });
  });

  it('fills in one pass: a category named "{actual}" is shown as typed', () => {
    const { title, summary } = tell({ kind: 'category-high', values: { category: '{actual}', actual: '$310.00', typical: '$200.00', month: 'November 2026' } });

    expect(title).toBe('{actual} is above your normal month');
    expect(summary).toBe('$310.00 is recorded for {actual} in November 2026. A typical month is $200.00.');
  });

  it('text with special replacement patterns is shown as typed', () => {
    expect(tell({ kind: 'bill-upcoming', values: { bill: "$& $1 $'", amount: '$45.00', due: 'today' } }).title).toBe("$& $1 $' is due soon");
  });

  it('accepts another narrator', () => {
    const narrator = { narrate: () => ({ title: 'Soon', summary: '{bill}, {amount}, {due}' }) };
    expect(tell({ kind: 'bill-upcoming', values: { bill: 'Phone', amount: '$45.00', due: 'today' } }, narrator)).toEqual({ title: 'Soon', summary: 'Phone, $45.00, today' });
  });
});

describe('checkText', () => {
  const good = { title: '{bill} is due soon', summary: '{bill} ({amount}) is due {due}.' };
  const check = (over) => checkText('bill-upcoming', { ...good, ...over });

  it('accepts a good text', () => {
    expect(check({})).toEqual([]);
  });

  it.each([
    ['a digit', '{bill} ({amount}) is due {due} in 3 days.'],
    ['a digit in another script', '{bill} ({amount}) is due {due} in ٣ days.'],
    ['a currency sign', '{bill} (${amount}) is due {due}.'],
    ['another currency sign', '{bill} (€{amount}) is due {due}.'],
    ['a percent sign', '{bill} ({amount}) is due {due}, up a few %.'],
    ['a number word', '{bill} ({amount}) is due {due}, in two days.'],
    ['a number word with a capital', 'Twice now: {bill} ({amount}) is due {due}.'],
    ['another number word', '{bill} ({amount}) is due {due}, double the last.'],
    ['an advice word', '{bill} ({amount}) is due {due}. You should pay it.'],
    ['an unknown token', '{bill} ({amount}) is due {due} for {actual}.'],
    ['a missing token', '{bill} is due {due}.'],
    ['a stray brace', '{bill} ({amount}) is due {due}.}'],
    ['an unclosed token', '{bill} ({amount}) is due {due} {bill.'],
    ['a line break', '{bill} ({amount})\nis due {due}.'],
    ['a tag', '{bill} ({amount}) is due <b>{due}</b>.'],
    ['a link', '{bill} ({amount}) is due {due}. See https://example.com'],
    ['too much text', `{bill} ({amount}) is due {due}. ${'so '.repeat(100)}`],
    ['no text', ''],
  ])('catches %s in the summary', (_, summary) => {
    expect(check({ summary }).length).toBeGreaterThan(0);
  });

  it('checks the title too', () => {
    expect(check({ title: '' }).length).toBeGreaterThan(0);
    expect(check({ title: 'x'.repeat(61) }).length).toBeGreaterThan(0);
    expect(check({ title: '{bill} costs half' }).length).toBeGreaterThan(0);
    expect(check({ title: 'x'.repeat(60) })).toEqual([]);
  });

  it('only whole words count: "someone" and "often" are fine', () => {
    expect(check({ summary: 'Someone often pays {bill} ({amount}), due {due}.' })).toEqual([]);
  });
});

// The values a detector hands over, turned into the finished sentence.
describe('finished sentences from real findings', () => {
  const sentence = (detect, input) => tell(run(detect, input)[0]).summary;
  const cut = 'x'.repeat(200);

  it('category-high and unusual-charge', () => {
    const food = SIX_MONTHS.flatMap((m) => [...tracked(m), tx(`${m}-10`, 'Food', 20000)]);
    expect(sentence(categoryHigh, { transactions: [...food, tx('2026-11-05', 'Food', 31000)] })).toBe(
      '$310.00 is recorded for Food in November 2026. A typical month is $200.00.',
    );
    const tools = SIX_MONTHS.flatMap((m) => [tx(`${m}-01`, 'Tools', 2000), tx(`${m}-02`, 'Tools', 2000)]);
    expect(sentence(unusualCharge, { transactions: [...tools, tx('2026-11-05', 'Tools', 38900)] })).toBe(
      '$389.00 on Nov 5, 2026 is well above your typical Tools charge of $20.00.',
    );
  });

  it('possible-duplicate, with a note as typed, without one, and with a 200-character one', () => {
    const twice = (note, cents = 5000) => ({ transactions: [1, 2].map(() => tx('2026-11-05', 'Fun', cents, { note })) });
    expect(sentence(possibleDuplicate, twice('City Cinema'))).toBe('City Cinema for $50.00 is recorded more than once on Nov 5, 2026. It may be a repeat.');
    expect(sentence(possibleDuplicate, twice(''))).toMatch(/^Fun for \$50\.00 /);

    const long = `${'x'.repeat(49)}…`; // 50 characters in all
    expect(sentence(possibleDuplicate, twice(cut))).toBe(`${long} for $50.00 is recorded more than once on Nov 5, 2026. It may be a repeat.`);
    expect(tell(run(possibleDuplicate, twice('y'.repeat(50)))[0]).title).toBe(`Possible repeat: ${'y'.repeat(50)}`); // not cut
  });

  it('recurring', () => {
    const months = ['2026-08-05', '2026-09-05', '2026-10-05', '2026-11-05'];
    const series = (amounts) => ({ transactions: amounts.map((cents, i) => tx(months[i], 'Fun', cents, { note: 'StreamBox' })) });
    expect(sentence(recurring, series([1599, 1599, 1599, 1899]))).toBe('Your monthly StreamBox charge went from $15.99 to $18.99.');
    expect(sentence(recurring, series([1599, 1599, 1599, 1599]))).toBe(
      'StreamBox looks like a monthly charge of about $15.99. It is not on your Bills page.',
    );
  });

  it('bill-upcoming', () => {
    expect(sentence(billUpcoming, { bills: [bill('Phone', 4500, '2026-11-23')] })).toMatch(/^Phone \(\$45\.00\) is due .*Nov 23.*\.$/);
  });
});
