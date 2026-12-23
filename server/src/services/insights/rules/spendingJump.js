import { money } from '../format.js';

// A jump has to be big in dollars AND in percent, so neither a $3 coffee that doubled
// nor normal wobble in a large rent payment gets flagged. Both edges count as a jump.
export const JUMP_MIN_CENTS = 5000; // at least $50 more than last month
export const JUMP_MIN_RATIO = 0.5; // and at least 50% more

// The one category whose spending went up the most compared with last month, or null.
// Categories are matched ignoring capital letters, like the dashboard. Exported so Case
// Files findings can say when they are about the same category.
export function findJump({ summary, previous }) {
  const before = new Map(previous.byCategory.map((c) => [c.category.toLowerCase(), c.expenseCents]));

  let biggest = null;
  for (const { category, expenseCents: now } of summary.byCategory) {
    const was = before.get(category.toLowerCase()) ?? 0;
    const increase = now - was;
    const bigEnough = increase >= JUMP_MIN_CENTS && (was === 0 || increase / was >= JUMP_MIN_RATIO);
    if (bigEnough && (!biggest || increase > biggest.increase)) biggest = { category, now, was, increase };
  }
  return biggest;
}

export default {
  id: 'spending-jump',
  title: 'Biggest spending jump',
  severity: 'medium',
  check({ summary, previous }) {
    const biggest = findJump({ summary, previous });
    if (!biggest) return null;

    const { category, now, was } = biggest;
    if (was === 0) return { reason: `You spent ${money(now)} on ${category} this month and nothing last month.` };
    return {
      reason: `${category} spending jumped from ${money(was)} last month to ${money(now)} (+${Math.round(((now - was) / was) * 100)}%).`,
    };
  },
};
