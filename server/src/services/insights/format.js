// Text helpers for clue messages, so every clue writes money and dates the same way
// the app's pages do (US dollars; dates and months in UTC, like every stored date).

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const day = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const monthName = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });

export const money = (cents) => usd.format(cents / 100); // 1250 -> "$12.50"
export const date = (isoDay) => day.format(new Date(`${isoDay}T00:00:00Z`)); // "2026-11-01" -> "Nov 1, 2026"
export const month = (isoMonth) => monthName.format(new Date(`${isoMonth}-01T00:00:00Z`)); // "2026-11" -> "November 2026"
