import { money, month as monthName } from '../../insights/format.js';
import { MONTHS_NEEDED, sum } from '../history.js';
import { shorten } from '../narrator.js';
import { confidence, median, spread } from '../stats.js';
import { CANDIDATE_FACTOR, limit } from '../thresholds.js';

export const SPREADS = 3; // how many usual spreads above typical
export const MIN_MARGIN_CENTS = 2500; // and never less than $25
const SPREAD_FLOOR_CENTS = 500;

// Categories well above the user's own normal month. An unfinished month is compared with
// full months: already being over one is true however many days are left.
export function detect({ month, n, baseline, categories }) {
  if (n < MONTHS_NEEDED) return [];

  const found = [];
  for (const { key, label, totals, inMonth, isBills } of categories.values()) {
    const monthsUsed = totals.filter((cents) => cents > 0).length;
    if (isBills || monthsUsed < MONTHS_NEEDED || monthsUsed <= n / 2) continue;

    const typical = median(totals);
    const usualSpread = spread(totals, SPREAD_FLOOR_CENTS);
    const margin = Math.round(Math.max(SPREADS * usualSpread, MIN_MARGIN_CENTS));
    const actual = sum(inMonth);
    const refunded = sum(inMonth.filter((e) => e.refunded));
    // Money that came back is no reason to flag, so the rest must be high on its own. The
    // figures shown stay the dashboard's.
    const excess = actual - refunded - typical;
    if (excess < limit(margin, CANDIDATE_FACTOR)) continue;

    const flaggedFrom = (factor) => money(typical + limit(margin, factor));
    found.push({
      kind: 'category-high',
      parts: [key],
      instance: month,
      severity: 'medium',
      dismissible: true,
      excess,
      margin,
      values: { category: shorten(label), actual: money(actual), typical: money(typical), month: monthName(month) },
      evidence: (factor) => [
        ...baseline.map((m, i) => ({ label: monthName(m), value: money(totals[i]) })),
        { label: 'Typical month', value: money(typical) },
        { label: 'This month', value: money(actual) },
        ...(refunded > 0 ? [{ label: 'Refunded this month', value: money(refunded) }] : []),
        { label: 'Flagged from', value: flaggedFrom(factor) },
      ],
      method: (factor) => `Flagged because this month reached ${flaggedFrom(factor)}, which is well above your usual range.`,
      confidence: confidence('category-high', n, usualSpread > 0.5 * typical),
    });
  }
  return found;
}
