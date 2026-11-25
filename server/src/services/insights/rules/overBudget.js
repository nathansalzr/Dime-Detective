import { money } from '../format.js';

// Every budget whose spending passed its limit this month (US-5's overLimit: more than
// the limit, so exactly at the limit is not over).
export default {
  id: 'over-budget',
  title: 'Over budget',
  severity: 'high',
  check({ budgets }) {
    const over = budgets.filter((b) => b.overLimit);
    if (over.length === 0) return null;
    return {
      reason: over.map((b) => `${b.category} is ${money(b.spentCents - b.limitCents)} over its ${money(b.limitCents)} limit.`).join(' '),
    };
  },
};
