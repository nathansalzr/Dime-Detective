// Detectors return anything that reaches 80% of its margin, because feedback marked
// "useful" lowers the bar that far. index.js then applies the real factor.
export const CANDIDATE_FACTOR = 0.8;

export const limit = (margin, factor) => Math.round(margin * factor);
