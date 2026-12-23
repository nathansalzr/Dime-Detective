import { Types } from 'mongoose';
import { buildHistory } from '../src/services/caseFiles/history.js';

// Shared by the Case Files Studio tests. Rows look like what the database returns for a lean
// query, so the pure functions can be tested without one. All amounts are in cents.

export const day = (iso) => new Date(`${iso}T00:00:00Z`);

let created = 0;

export const tx = (date, category, amountCents, over = {}) => {
  created += 1;
  return {
    _id: new Types.ObjectId(),
    type: 'expense',
    category,
    note: '',
    amountCents,
    date: day(date),
    createdAt: new Date(Date.UTC(2026, 0, 1) + created * 1000), // later in the test = created later
    ...over,
  };
};

export const refund = (date, category, amountCents, over = {}) => tx(date, category, amountCents, { type: 'income', ...over });

export const bill = (name, amountCents, dueDate, over = {}) => ({
  _id: new Types.ObjectId(),
  name,
  amountCents,
  dueDate: day(dueDate),
  dueDay: Number(dueDate.slice(8)),
  frequency: 'monthly',
  ...over,
});

// May to October 2026: the six baseline months when the month looked at is November 2026.
export const SIX_MONTHS = ['2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10'];

// Three small charges on the 1st, which make a month "tracked" and let the first month count.
export const tracked = (month) => ['A', 'B', 'C'].map((c) => tx(`${month}-01`, `Filler ${c}`, 100));

export const history = ({ transactions = [], goals = [], bills = [], today = '2026-11-20', month = today.slice(0, 7) }) =>
  buildHistory({ month, today, transactions: [...transactions].sort((a, b) => b.date - a.date || b.createdAt - a.createdAt), goals, bills });

// Detectors also return near misses (from 0.8 x margin). These are the ones that show without feedback.
export const shown = (candidates) => candidates.filter((c) => c.excess >= c.margin);

export const run = (detect, input) => shown(detect(history(input)));

// evidence and method may be functions of the feedback factor.
export const evidenceOf = (finding, factor = 1) => (typeof finding.evidence === 'function' ? finding.evidence(factor) : finding.evidence);

export const labels = (finding) => evidenceOf(finding).map((row) => row.label);
export const valueOf = (finding, label) => evidenceOf(finding).find((row) => row.label === label)?.value;
export const levelOf = (confidence) => confidence?.level ?? confidence;
