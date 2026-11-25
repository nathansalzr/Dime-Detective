import { money, month } from '../format.js';

// More went out on spending than came in this month. Uses the dashboard's numbers
// (US-8), so money saved to goals doesn't count as spending (D-1).
export default {
  id: 'spending-over-income',
  title: 'Spending more than you earn',
  severity: 'medium',
  check({ month: m, summary }) {
    const { incomeCents, expenseCents } = summary;
    if (expenseCents <= incomeCents) return null;
    return {
      reason: `You spent ${money(expenseCents - incomeCents)} more than you earned in ${month(m)} (${money(expenseCents)} spent, ${money(incomeCents)} earned).`,
    };
  },
};
