import { money, month as monthName } from '../insights/format.js';
import { nextDueDate } from '../recurrence.js';
import { dayOfMonth, daysBetween, monthOf, toDay, toUtcDate } from './dates.js';
import { groupBy, MONTHS_NEEDED, sum } from './history.js';
import { confidence, median, near } from './stats.js';

// Where this month may end: what is recorded, plus bills still due, plus what the user's
// past months usually still had to come. When the data is unclear it returns null,
// because a wrong but confident number is worse than none.

const MAX_STEPS = 2000; // enough for a weekly bill untouched for 38 years
const HALF_CYCLE_DAYS = { weekly: 3, biweekly: 7, monthly: 14 };
const PAID_SHARE = 0.5; // of a bill, before it counts as paid
const FEW_CHARGES = 3;
const PAIR_MONTHS = 3;
const MOSTLY_IN = 0.5; // of a group's median month, before its few charges count as complete
const LARGE_SHARE = 0.1; // of the expected total
const STOPPED_DAYS = 10;

// Every due date of a bill inside the month. Earlier ones are left out: an old unpaid
// cycle isn't part of this month's spending.
function dueDatesIn(bill, month) {
  const dates = [];
  let due = toUtcDate(bill.dueDate);
  for (let step = 0; step < MAX_STEPS && monthOf(toDay(due)) <= month; step += 1) {
    if (monthOf(toDay(due)) === month) dates.push(toDay(due));
    due = nextDueDate(due, bill.frequency, bill.dueDay);
  }
  return dates;
}

// The bill amounts still to be paid this month. A payment typed by hand doesn't move the
// bill's due date, so it is matched here. It goes to one open due date: a similar amount
// first (two bills can share a name), then the closest date. A payment can be late by any
// number of days, but early by half a cycle at most; before that it is more likely a late
// payment for the cycle before. Part payments add up until they reach half the bill.
function unpaidBills(bills, charges, month) {
  const open = bills.flatMap((bill) => dueDatesIn(bill, month).map((date) => ({ bill, date, paid: 0 })));
  for (const charge of charges) {
    const [due] = open
      .filter(
        ({ bill, date, paid }) =>
          paid < PAID_SHARE * bill.amountCents &&
          charge.billIds.includes(bill.id) &&
          (!bill.lastPaidDate || charge.date > bill.lastPaidDate) &&
          daysBetween(charge.date, date) <= HALF_CYCLE_DAYS[bill.frequency],
      )
      .sort((x, y) => {
        const similar = ({ bill }) => Number(near(charge.amountCents, bill.amountCents));
        const away = ({ date }) => Math.abs(daysBetween(charge.date, date));
        return similar(y) - similar(x) || away(x) - away(y);
      });
    if (due) due.paid += charge.amountCents;
  }
  return open.filter(({ bill, paid }) => paid < PAID_SHARE * bill.amountCents).map(({ bill }) => bill.amountCents);
}

// Charges grouped by category. A category-and-note pair charged once in each of the latest
// 3 months for about the same amount gets its own group, so rent stays apart from other
// spending in "Home".
function groupCharges(charges, baseline) {
  const recent = baseline.slice(-PAIR_MONTHS);
  const groups = [];
  const rest = [];
  for (const pair of groupBy(charges, (e) => JSON.stringify([e.key, e.noteKey])).values()) {
    const latest = recent.map((m) => pair.filter((e) => e.month === m));
    const once = latest.every((list) => list.length === 1);
    const amounts = once ? latest.map(([e]) => e.amountCents) : [];
    if (once && amounts.every((cents) => near(cents, median(amounts)))) groups.push(pair);
    else rest.push(...pair);
  }
  return [...groups, ...groupBy(rest, (e) => e.key).values()];
}

// One group: what it adds to each replayed month, and what the quiet cases need to know.
function replay(charges, { month, baseline, today, lastDay }) {
  const now = charges.filter((e) => e.month === month);
  const past = baseline.map((m) => charges.filter((e) => e.month === m));
  const usualCount = median(past.map((list) => list.length));
  const few = usualCount <= FEW_CHARGES;
  const typical = median(past.map(sum));
  const recorded = sum(now);
  const day = dayOfMonth(today);
  // two small charges don't stand in for the rent that is still to come
  const mostlyIn = recorded >= MOSTLY_IN * typical;

  // in a group of few charges, the ones that make up most of a month decide when it is late
  const large = past.flat().filter((e) => e.amountCents >= MOSTLY_IN * typical);

  let adds;
  if (!few) {
    const later = sum(now.filter((e) => e.date > today));
    const lastNumber = dayOfMonth(lastDay);
    adds = past.map((list) => Math.max(0, sum(list.filter((e) => e.day > day && e.day <= lastNumber)) - later));
  } else if (now.length >= usualCount && mostlyIn) {
    adds = past.map(() => 0);
  } else {
    adds = past.map((list) => Math.max(0, sum(list) - recorded));
  }

  return {
    adds,
    missing: few ? !mostlyIn : now.length === 0,
    typical,
    everyMonth: past.every((list) => list.length > 0),
    latestDay: Math.max(0, ...(few && large.length > 0 ? large : past.flat()).map((e) => e.day)),
  };
}

// A large group that is still missing (nothing recorded, or less than half for a group of
// few charges) is a problem when it may be the same money as a
// bill under another name, or when it may simply have stopped.
function isUnclear(group, { expected, billAmounts, day }) {
  if (!group.missing || group.typical === 0 || group.typical < LARGE_SHARE * expected) return false;
  if (billAmounts.some((cents) => near(group.typical, cents))) return true;
  return group.everyMonth && day > group.latestDay + STOPPED_DAYS;
}

export function forecast(history) {
  const { month, today, lastDay, n, baseline, expenses, bills, monthTotals } = history;
  if (monthOf(today) !== month || n < MONTHS_NEEDED || today === lastDay) return null;

  const inMonth = expenses.filter((e) => e.month === month);
  const recorded = sum(inMonth);
  const unpaid = unpaidBills(bills, inMonth, month);
  const billsDue = unpaid.reduce((total, cents) => total + cents, 0);

  const others = expenses.filter((e) => !e.isBill && !e.refunded && (e.month === month || baseline.includes(e.month)));
  const groups = groupCharges(others, baseline).map((charges) => replay(charges, history));
  const rests = baseline.map((_, i) => groups.reduce((total, group) => total + group.adds[i], 0));
  const rest = median(rests);
  const tenth = Math.round(rest / 10);

  const known = recorded + billsDue;
  const expected = known + rest;
  const low = known + Math.min(...rests, rest - tenth);
  const high = known + Math.max(...rests, rest + tenth);

  // no width means nothing is left to predict, and "between $5 and $5" helps nobody
  if (low === high || high - low > expected) return null;
  const billAmounts = [...unpaid, ...inMonth.filter((e) => e.isBill).map((e) => e.amountCents)];
  if (groups.some((group) => isUnclear(group, { expected, billAmounts, day: dayOfMonth(today) }))) return null;

  const later = sum(inMonth.filter((e) => e.date > today));
  return {
    expectedCents: expected,
    lowCents: low,
    highCents: high,
    values: { expected: money(expected), low: money(low), high: money(high), month: monthName(month) },
    confidence: confidence('month-forecast', n, high - low > 0.5 * expected),
    evidence: [
      { label: 'Recorded so far', value: money(recorded - later) },
      ...(later > 0 ? [{ label: 'Dated later this month', value: money(later) }] : []),
      { label: 'Usually still to come', value: money(rest) },
      ...(billsDue > 0 ? [{ label: 'Bills still due', value: money(billsDue) }] : []),
      { label: 'Usual month', value: money(median(monthTotals)) },
    ],
    method:
      'What is recorded, plus bills still due, plus what your past months usually still had to come. The real total can fall outside this range.',
  };
}
