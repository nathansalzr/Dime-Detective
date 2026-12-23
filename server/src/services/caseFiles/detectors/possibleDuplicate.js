import { date, money } from '../../insights/format.js';
import { copyKey, groupBy } from '../history.js';
import { shorten } from '../narrator.js';
import { confidence } from '../stats.js';

export const MIN_CENTS = 1000; // two $2.50 bus fares are normal
export const MIN_CENTS_NO_NOTE = 5000; // without a note there is less to tell two charges apart

const chargeKey = (e) => JSON.stringify([e.key, e.noteKey, e.amountCents]);

// The same charge recorded more than once on one day. If the user has done it before, it
// is a habit and not a mistake, so only the first time counts. A repeat that was paid back
// was a mistake, and one that paid a bill says nothing, so neither makes a habit.
export function detect({ month, today, expenses }) {
  const found = [];
  const repeatedBefore = new Set();

  // expenses are oldest first, so the groups are too
  for (const copies of groupBy(expenses, copyKey).values()) {
    if (copies.length < 2) continue;
    const latest = copies.at(-1); // recorded last
    const habit = repeatedBefore.has(chargeKey(latest));
    if (copies.filter((e) => !e.refunded && !e.isBill).length > 1) repeatedBefore.add(chargeKey(latest));

    if (habit || latest.month !== month || latest.date > today) continue;
    if (latest.amountCents < (latest.noteKey ? MIN_CENTS : MIN_CENTS_NO_NOTE)) continue;
    if (copies.some((e) => e.refunded || e.isBill)) continue;

    found.push({
      kind: 'possible-duplicate',
      parts: [latest.key, latest.noteKey, latest.amountCents],
      instance: latest.id,
      severity: 'medium',
      dismissible: true,
      excess: latest.amountCents * (copies.length - 1),
      margin: 0,
      values: { name: shorten(latest.note || latest.category), amount: money(latest.amountCents), date: date(latest.date) },
      evidence: [
        { label: 'Date', value: date(latest.date) },
        ...(latest.note ? [{ label: 'Note', value: latest.note }] : []),
        { label: 'Amount', value: money(latest.amountCents) },
        { label: 'Times recorded', value: String(copies.length) },
      ],
      method: 'Flagged because the date, amount, category and note are all the same, and no earlier day has a repeat like it.',
      confidence: confidence('possible-duplicate'),
    });
  }
  return found;
}
