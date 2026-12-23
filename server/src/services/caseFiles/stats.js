// The statistics behind Case Files findings. Pure functions over whole cents. Medians are
// used instead of averages so one odd month or charge can't move what counts as "usual".

// The middle value. An even count gives the rounded mean of the two middle values, and an
// empty list gives 0.
export function median(values) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle] : Math.round((sorted[middle - 1] + sorted[middle]) / 2);
}

// Median distance from the median: how much the values usually vary.
export function mad(values) {
  const center = median(values);
  return median(values.map((value) => Math.abs(value - center)));
}

// How far from typical still counts as ordinary. 1.4826 puts the MAD on the same scale as a
// standard deviation. The 10% and the floor cover identical amounts, where the MAD is 0.
export function spread(values, floor) {
  return Math.max(Math.round(1.4826 * mad(values)), Math.round(median(values) / 10), floor);
}

// Close enough to be the same payment: within 10% of b, or $1 if that is more.
export const near = (a, b) => Math.abs(a - b) <= Math.max(b / 10, 100);

// The smallest count for "medium" and for "high", and the words that explain the count.
const byMonths = { medium: 4, high: 6, basis: (count) => `Based on ${count} months` };
const byRun = { medium: 4, high: 6, basis: (count) => `Based on ${count} charges` };
const CONFIDENCE = {
  'category-high': byMonths,
  // never "high": on trial data the real total often ended outside the range
  'month-forecast': { ...byMonths, high: Infinity },
  'unusual-charge': { medium: 15, high: 30, basis: (count) => `Based on ${count} earlier charges` },
  'recurring-price-up': byRun,
  'recurring-untracked': byRun,
};
const FIXED = {
  'possible-duplicate': { level: 'medium', basis: 'Same date, amount, category and note' },
  'bill-upcoming': { level: 'certain', basis: 'From your Bills page' },
};
const LEVELS = ['low', 'medium', 'high'];

// How much history stands behind a finding, as { level, basis }. Noisy history goes down
// one level, never below low.
export function confidence(kind, count, noisy = false) {
  if (FIXED[kind]) return { ...FIXED[kind] };
  const { medium, high, basis } = CONFIDENCE[kind];
  const level = count >= high ? 2 : count >= medium ? 1 : 0;
  return { level: LEVELS[Math.max(0, level - (noisy ? 1 : 0))], basis: basis(count) };
}
