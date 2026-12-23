import { date, money } from '../../insights/format.js';
import { nextDueDate } from '../../recurrence.js';
import { addDays, daysBetween, toDay, toUtcDate } from '../dates.js';
import { groupBy, withoutCopies } from '../history.js';
import { shorten } from '../narrator.js';
import { confidence, median, near } from '../stats.js';
import { CANDIDATE_FACTOR, limit } from '../thresholds.js';

// min and max: days between two charges. needed: charges before it counts as a pattern.
// grace: days a charge may be late before the series counts as ended.
export const CADENCES = [
  { name: 'weekly', min: 6, max: 8, needed: 4, grace: 3, label: 'Weekly', apart: 'a week' },
  { name: 'biweekly', min: 13, max: 15, needed: 3, grace: 5, label: 'Every 2 weeks', apart: '2 weeks' },
  { name: 'monthly', min: 26, max: 35, needed: 3, grace: 10, label: 'Monthly', apart: 'a month' },
];
export const PRICE_UP_RUN = 4;
export const PRICE_UP_MIN_CENTS = 100;
const PRICE_UP_EARLIER = 3;
const PRICE_UP_MOST = 2; // more than double is probably a different purchase

const amounts = (charges) => charges.map((c) => c.amountCents);

// Every amount within 2% of their median, or 50 cents if that is more.
function isSteady(charges) {
  const middle = median(amounts(charges));
  return charges.every((c) => Math.abs(c.amountCents - middle) <= Math.max(middle / 50, 50));
}

// The latest charges that keep one rhythm, or null when there is no active pattern.
function findRun(charges, asOf) {
  const gapBefore = (i) => daysBetween(charges[i - 1].date, charges[i].date);
  const last = charges.length - 1;
  if (last < 1) return null;
  const cadence = CADENCES.find(({ min, max }) => gapBefore(last) >= min && gapBefore(last) <= max);
  if (!cadence) return null;

  let start = last;
  while (start > 0 && gapBefore(start) >= cadence.min && gapBefore(start) <= cadence.max) start -= 1;
  const run = charges.slice(start);
  if (run.length < cadence.needed) return null;

  // the latest day seen, so a charge on the 31st is expected on Mar 31 after Feb 28
  const day = Math.max(...run.map((c) => c.day));
  const expected = toDay(nextDueDate(toUtcDate(charges[last].date), cadence.name, day));
  return asOf <= addDays(expected, cadence.grace) ? { cadence, run, expected } : null;
}

function priceUp({ cadence, run }, month) {
  const latest = run.at(-1);
  if (run.length < PRICE_UP_RUN || latest.month !== month) return null;
  const earlier = run.slice(-1 - PRICE_UP_EARLIER, -1);
  const base = median(amounts(earlier));
  if (!isSteady(earlier) || latest.amountCents > PRICE_UP_MOST * base) return null;

  const margin = Math.round(Math.max(base / 20, PRICE_UP_MIN_CENTS)); // 5%, at least $1
  const excess = latest.amountCents - base;
  if (excess < limit(margin, CANDIDATE_FACTOR)) return null;

  return {
    kind: 'recurring-price-up',
    parts: [latest.key, latest.noteKey],
    instance: latest.id,
    severity: 'low',
    dismissible: true,
    excess,
    margin,
    values: {
      name: shorten(latest.note || latest.category),
      before: money(base),
      now: money(latest.amountCents),
      cadence: cadence.name,
    },
    evidence: [
      ...earlier.map((c) => ({ label: date(c.date), value: money(c.amountCents) })),
      { label: `${date(latest.date)} (latest)`, value: money(latest.amountCents) },
    ],
    method: (factor) =>
      `Flagged because the latest charge is at least ${money(limit(margin, factor))} more than the ${money(base)} you usually paid.`,
    confidence: confidence('recurring-price-up', run.length),
  };
}

function untracked({ cadence, run, expected }, bills) {
  const recent = run.slice(-cadence.needed);
  const latest = recent.at(-1);
  if (!isSteady(recent)) return null;
  // without a note, an ordinary weekly shop would look like a subscription
  if (cadence.name !== 'monthly' && !latest.noteKey) return null;
  const amount = median(amounts(recent));
  if (bills.some((bill) => bill.frequency === cadence.name && near(bill.amountCents, amount))) return null;

  return {
    kind: 'recurring-untracked',
    parts: [latest.key, latest.noteKey],
    instance: 'series',
    severity: 'low',
    dismissible: true,
    excess: amount,
    margin: 0,
    values: {
      name: shorten(latest.note || latest.category),
      amount: money(amount),
      cadence: cadence.name,
      expected: date(expected),
    },
    evidence: [
      ...recent.map((c) => ({ label: date(c.date), value: money(c.amountCents) })),
      { label: 'How often', value: cadence.label },
      { label: 'Next expected', value: date(expected) },
    ],
    method: `Flagged because the latest ${recent.length} charges came about ${cadence.apart} apart for nearly the same amount, and no bill on your Bills page matches them.`,
    confidence: confidence('recurring-untracked', run.length),
  };
}

// Charges that repeat on a rhythm: the price went up, or it isn't on the Bills page. A
// series gives at most one finding. A rise just under its limit (kept in case feedback
// lowers the limit) only counts when nothing else matches.
export function detect({ month, asOf, expenses, bills }) {
  const found = [];
  const open = expenses.filter((e) => !e.refunded && e.billIds.length === 0);
  for (const charges of groupBy(open, (e) => JSON.stringify([e.key, e.noteKey])).values()) {
    const series = findRun(withoutCopies(charges), asOf);
    if (!series) continue;
    const rise = priceUp(series, month);
    const finding = rise && rise.excess >= rise.margin ? rise : (untracked(series, bills) ?? rise);
    if (finding) found.push(finding);
  }
  return found;
}
