// Day math on plain YYYY-MM-DD strings, in UTC like every stored date. Strings compare in
// date order, so the rest of this folder can use < and > on them.

const DAY_MS = 24 * 60 * 60 * 1000;

export const toUtcDate = (day) => new Date(`${day}T00:00:00Z`);
export const toDay = (value) => new Date(value).toISOString().slice(0, 10);
export const utcToday = () => toDay(Date.now());

export const addDays = (day, count) => toDay(toUtcDate(day).getTime() + count * DAY_MS);
export const daysBetween = (from, to) => Math.round((toUtcDate(to) - toUtcDate(from)) / DAY_MS);

export const monthOf = (day) => day.slice(0, 7);
export const dayOfMonth = (day) => Number(day.slice(8, 10));

// "2026-02" -> "2026-02-28"
export function lastDayOf(month) {
  const [year, number] = month.split('-').map(Number);
  return toDay(Date.UTC(year, number, 0));
}
