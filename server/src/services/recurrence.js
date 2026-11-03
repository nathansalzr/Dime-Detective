// Date math for recurring bills (T29). Pure functions, no database.

export const FREQUENCIES = ['weekly', 'biweekly', 'monthly'];

// Number of days in a month. month is 0-11 like JS Date.
function daysInMonth(year, month) {
  return new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
}

// Returns the next due date after `date` for the given frequency.
// Dates are treated as plain days in UTC, same as the rest of the app.
//
// Monthly keeps the same day of the month when it can. If the next month is
// shorter, it uses the last day of that month instead (Jan 31 -> Feb 28, or
// Feb 29 in a leap year). This is on purpose: plain setUTCMonth(+1) on Jan 31
// gives Mar 3, which is wrong for a bill.
//
// dayOfMonth is the day the bill is really due (e.g. 31). Pass it so a short
// month doesn't stick: Jan 31 -> Feb 28 -> Mar 31, not Mar 28. It defaults to
// the day of `date`, which is right whenever that day fits in every month.
export function nextDueDate(date, frequency, dayOfMonth = new Date(date).getUTCDate()) {
  const next = new Date(date);

  if (frequency === 'weekly') {
    next.setUTCDate(next.getUTCDate() + 7);
    return next;
  }

  if (frequency === 'biweekly') {
    next.setUTCDate(next.getUTCDate() + 14);
    return next;
  }

  if (frequency === 'monthly') {
    const year = next.getUTCFullYear();
    const month = next.getUTCMonth();

    // month + 1 can be 12, Date.UTC handles that by rolling into the next year
    const lastDay = daysInMonth(year, month + 1);
    return new Date(Date.UTC(year, month + 1, Math.min(dayOfMonth, lastDay)));
  }

  throw new Error(`unknown frequency: ${frequency}`);
}
