// Display helpers for money and dates (see docs/API.md "Frontend notes").

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

// 1250 -> "$12.50". Amounts are stored as positive integer cents.
export function formatCents(amountCents) {
  return usd.format(amountCents / 100);
}

// 1250 -> "12.50", for putting a saved amount back into an input. Integer math,
// so there's no floating-point rounding.
export function centsToAmount(amountCents) {
  return `${Math.floor(amountCents / 100)}.${String(amountCents % 100).padStart(2, '0')}`;
}

// "2026-10-09" -> "Oct 9, 2026". The API sends a plain day, so format it in UTC;
// in the user's local timezone it could show as the previous day.
const day = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

export function formatDate(isoDay) {
  return day.format(new Date(`${isoDay}T00:00:00Z`));
}

// "2026-11" -> "Nov 2026" (or "November 2026" with long). Formatted in UTC for the same reason.
const monthShort = new Intl.DateTimeFormat('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
const monthLong = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });

export function formatMonth(isoMonth, { long = false } = {}) {
  return (long ? monthLong : monthShort).format(new Date(`${isoMonth}-01T00:00:00Z`));
}

// Same order as GET /api/transactions: newest date first, then newest created first.
export function newestFirst(a, b) {
  if (a.date !== b.date) return a.date < b.date ? 1 : -1;
  return String(b.createdAt).localeCompare(String(a.createdAt));
}

// Whole-number percent of a savings goal that is saved, 0 to 100. Rounded down so a goal
// that is $1 short never reads "100%"; stops at 100 once the target is passed.
export function goalPercent(savedCents, targetCents) {
  return Math.min(100, Math.floor((savedCents / targetCents) * 100));
}
