import { date, money } from '../../insights/format.js';
import { withoutCopies } from '../history.js';
import { shorten } from '../narrator.js';
import { confidence, median, spread } from '../stats.js';
import { CANDIDATE_FACTOR, limit } from '../thresholds.js';

export const MIN_EARLIER = 8;
export const SPREADS = 5; // single charges vary more than monthly totals
export const MIN_MARGIN_CENTS = 5000;
const SPREAD_FLOOR_CENTS = 500;

// One charge far above what the user usually pays in that category, compared only with
// the charges before it.
export function detect({ month, today, categories }) {
  const found = [];
  for (const { key, label, expenses } of categories.values()) {
    const charges = withoutCopies(expenses.filter((e) => !e.isBill && !e.refunded));
    for (const charge of charges) {
      if (charge.month !== month || charge.date > today) continue;
      const earlier = charges.filter((e) => e.date < charge.date).map((e) => e.amountCents);
      if (earlier.length < MIN_EARLIER) continue;

      const largest = Math.max(...earlier);
      if (charge.amountCents <= largest) continue;

      const typical = median(earlier);
      const usualSpread = spread(earlier, SPREAD_FLOOR_CENTS);
      const margin = Math.round(Math.max(SPREADS * usualSpread, MIN_MARGIN_CENTS));
      const excess = charge.amountCents - typical;
      if (excess < limit(margin, CANDIDATE_FACTOR)) continue;

      found.push({
        kind: 'unusual-charge',
        parts: [key],
        instance: charge.id,
        severity: 'medium',
        dismissible: true,
        excess,
        margin,
        // what the category's total would lose without this charge, copies included
        totalCents: charge.amountCents * charge.copies,
        values: { category: shorten(label), amount: money(charge.amountCents), typical: money(typical), date: date(charge.date) },
        evidence: [
          { label: 'Date', value: date(charge.date) },
          ...(charge.note ? [{ label: 'Note', value: charge.note }] : []),
          { label: 'Amount', value: money(charge.amountCents) },
          { label: 'Typical charge', value: money(typical) },
          { label: 'Largest earlier charge', value: money(largest) },
          { label: 'Charges compared', value: String(earlier.length) },
        ],
        method: (factor) =>
          `Flagged because it reached ${money(typical + limit(margin, factor))} and is larger than every earlier charge in this category.`,
        confidence: confidence('unusual-charge', earlier.length, usualSpread > 0.5 * typical),
      });
    }
  }
  return found;
}
