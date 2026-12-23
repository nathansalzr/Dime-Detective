import { findJump } from '../insights/rules/spendingJump.js';
import { cleanMonth, shiftMonth, toMonth } from '../reports.js';
import { monthOf, utcToday } from './dates.js';
import { detect as billUpcoming } from './detectors/billUpcoming.js';
import { detect as categoryHigh } from './detectors/categoryHigh.js';
import { detect as possibleDuplicate } from './detectors/possibleDuplicate.js';
import { detect as recurring } from './detectors/recurring.js';
import { detect as unusualCharge } from './detectors/unusualCharge.js';
import { findingId, readFeedback } from './feedback.js';
import { forecast } from './forecast.js';
import { commonSpelling, loadHistory, MONTHS_NEEDED, sum } from './history.js';
import { tell } from './narrator.js';
import { limit } from './thresholds.js';

// Case Files findings: this month compared with the user's own history. The four US-9
// rules in services/insights are separate, and nothing here can hide them.

const DETECTORS = [billUpcoming, possibleDuplicate, unusualCharge, categoryHigh, recurring];

const SEVERITY_ORDER = ['medium', 'low'];
const KIND_ORDER = ['bill-upcoming', 'possible-duplicate', 'unusual-charge', 'category-high', 'recurring-price-up', 'recurring-untracked'];

const CAPS = [
  { kinds: ['unusual-charge'], most: 2 },
  { kinds: ['possible-duplicate'], most: 2 },
  { kinds: ['recurring-price-up', 'recurring-untracked'], most: 3 },
];
const CATEGORY_CAP = { kinds: ['category-high'], most: 3 };

const largestFirst = (a, b) => b.excess - a.excess || (a.id < b.id ? -1 : 1);

// Keeps the largest few of the given kinds and everything of any other kind.
function cap(list, { kinds, most }) {
  const kept = new Set(
    list
      .filter((c) => kinds.includes(c.kind))
      .sort(largestFirst)
      .slice(0, most),
  );
  return list.filter((c) => !kinds.includes(c.kind) || kept.has(c));
}

const reaches = (c, factor) => c.excess >= limit(c.margin, factor);

// The unusual charges that explain a high category: without them it would be ordinary.
function explainedBy(high, candidates) {
  const charges = candidates.filter((c) => c.kind === 'unusual-charge' && c.parts[0] === high.parts[0] && reaches(c, 1));
  const without = high.excess - charges.reduce((total, c) => total + c.totalCents, 0);
  return without < high.margin ? charges : [];
}

// From everything the detectors found to what the user sees (plan, section 3.8).
function choose(candidates, feedback) {
  // decided before feedback, so dismissing a charge can't bring up the same money again
  const explanations = new Map(candidates.filter((c) => c.kind === 'category-high').map((c) => [c, explainedBy(c, candidates)]));

  const hiddenByFeedback = (c) => !reaches(c, c.factor) || (c.dismissible && feedback.isDismissed(c.id));
  let shown = candidates.filter((c) => !hiddenByFeedback(c));
  for (const rule of CAPS) shown = cap(shown, rule);

  const visible = new Set(shown);
  shown = shown.filter((c) => !(explanations.get(c) ?? []).some((charge) => visible.has(charge) || hiddenByFeedback(charge)));
  shown = cap(shown, CATEGORY_CAP);

  return shown.sort(
    (a, b) =>
      SEVERITY_ORDER.indexOf(a.severity) - SEVERITY_ORDER.indexOf(b.severity) ||
      Number(b.usefulSubject) - Number(a.usefulSubject) ||
      KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) ||
      // for bills the instance is the due date: soonest first
      (a.kind === 'bill-upcoming' ? a.instance.localeCompare(b.instance) : 0) ||
      largestFirst(a, b),
  );
}

// One month's spending by category, in the same order as getSummary.
function summaryOf(history, month) {
  const byCategory = [];
  for (const { expenses } of history.categories.values()) {
    const inMonth = expenses.filter((e) => e.month === month);
    if (inMonth.length > 0) byCategory.push({ category: commonSpelling(inMonth), expenseCents: sum(inMonth) });
  }
  byCategory.sort((a, b) => b.expenseCents - a.expenseCents || a.category.localeCompare(b.category));
  return { byCategory };
}

// The folded category the "Biggest spending jump" rule names, so a finding about it can
// say so instead of looking like a second problem.
function jumpCategory(history) {
  const previousMonth = toMonth(shiftMonth(history.month, -1));
  if (history.droppedMonth && history.droppedMonth >= previousMonth) return null; // last month isn't fully loaded
  const jump = findJump({ summary: summaryOf(history, history.month), previous: summaryOf(history, previousMonth) });
  return jump && jump.category.toLowerCase();
}

const at = (value, factor) => (typeof value === 'function' ? value(factor) : value);

export async function getFindings(userId, query, { today = utcToday(), narrator } = {}) {
  const month = query?.month === undefined ? monthOf(today) : cleanMonth(query.month, 'month');
  const [history, feedback] = await Promise.all([loadHistory(userId, month, today), readFeedback(userId, today)]);

  const candidates = DETECTORS.flatMap((detect) => detect(history)).map((candidate) => {
    const { kind, parts, instance, margin } = candidate;
    const id = findingId(userId, kind, parts, instance);
    const subject = id.split('.')[1];
    return {
      ...candidate,
      id,
      // without a margin there is no limit for feedback to move
      factor: margin > 0 ? feedback.factorFor(kind, subject) : 1,
      usefulSubject: feedback.isUsefulSubject(kind, subject),
    };
  });

  const jump = jumpCategory(history);
  const aboutJump = (c) => jump !== null && ['category-high', 'unusual-charge'].includes(c.kind) && c.parts[0] === jump;

  const outlook = forecast(history);
  return {
    month,
    asOf: history.asOf,
    history: { state: history.state, monthsUsed: history.n, monthsNeeded: MONTHS_NEEDED },
    forecast: outlook && {
      expectedCents: outlook.expectedCents,
      lowCents: outlook.lowCents,
      highCents: outlook.highCents,
      ...tell({ kind: 'month-forecast', values: outlook.values }, narrator),
      confidence: outlook.confidence,
      evidence: outlook.evidence,
      method: outlook.method,
    },
    findings: choose(candidates, feedback).map((c) => ({
      id: c.id,
      kind: c.kind,
      severity: c.severity,
      ...tell(c, narrator),
      confidence: c.confidence,
      evidence: at(c.evidence, c.factor),
      method: at(c.method, c.factor),
      dismissible: c.dismissible,
      feedback: feedback.isUseful(c.id) ? 'useful' : null,
      relatedClue: aboutJump(c) ? 'spending-jump' : null,
    })),
    feedbackCount: feedback.count,
  };
}
