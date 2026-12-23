import { date, money } from '../../insights/format.js';
import { daysBetween } from '../dates.js';
import { shorten } from '../narrator.js';
import { confidence } from '../stats.js';

export const NOTICE_DAYS = 7;
export const WEEKLY_NOTICE_DAYS = 2; // with 7, a weekly bill would always show
export const URGENT_DAYS = 2;

const HOW_OFTEN = { weekly: 'Weekly', biweekly: 'Every 2 weeks', monthly: 'Monthly' };

// Bills due in the next few days, counted from today whatever month is asked for. An
// overdue bill is left to the overdue-bills rule.
export function detect({ bills, today }) {
  const found = [];
  for (const bill of bills) {
    const days = daysBetween(today, bill.dueDate);
    const notice = bill.frequency === 'weekly' ? WEEKLY_NOTICE_DAYS : NOTICE_DAYS;
    if (days < 0 || days > notice) continue;

    const urgent = days <= URGENT_DAYS;
    found.push({
      kind: 'bill-upcoming',
      parts: [bill.id],
      instance: bill.dueDate,
      severity: urgent ? 'medium' : 'low',
      dismissible: !urgent,
      excess: 0,
      margin: 0,
      values: { bill: shorten(bill.name), amount: money(bill.amountCents), due: date(bill.dueDate) },
      evidence: [
        { label: 'Amount', value: money(bill.amountCents) },
        { label: 'Due date', value: date(bill.dueDate) },
        { label: 'How often', value: HOW_OFTEN[bill.frequency] },
        ...(bill.lastPaidDate ? [{ label: 'Last paid', value: date(bill.lastPaidDate) }] : []),
      ],
      method: `Shown because this bill is due within ${notice} days.`,
      confidence: confidence('bill-upcoming'),
    });
  }
  return found;
}
