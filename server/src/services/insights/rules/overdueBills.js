import { date, money } from '../format.js';

// Bills whose due date has passed without being marked paid (US-7's overdue list).
export default {
  id: 'overdue-bills',
  title: 'Bills past due',
  severity: 'high',
  check({ overdueBills }) {
    if (overdueBills.length === 0) return null;
    const list = overdueBills.map((b) => `${b.name} (${money(b.amountCents)}, due ${date(b.dueDate)})`).join(', ');
    return { reason: overdueBills.length === 1 ? `${list} is past due.` : `${overdueBills.length} bills are past due: ${list}.` };
  },
};
