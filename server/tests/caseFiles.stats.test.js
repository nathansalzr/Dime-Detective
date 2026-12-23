import { describe, it, expect } from 'vitest';
import { confidence, mad, median, near, spread } from '../src/services/caseFiles/stats.js';
import { levelOf } from './caseFiles.helpers.js';

const level = (...args) => levelOf(confidence(...args));

describe('median and mad (whole cents)', () => {
  it('odd count: the middle value, in any order', () => {
    expect(median([300, 100, 200])).toBe(200);
  });

  it('even count: the rounded mean of the two middle values', () => {
    expect(median([400, 100, 200, 300])).toBe(250);
    expect(median([1, 2])).toBe(2);
  });

  it('does not change the list it is given', () => {
    const values = [3, 1, 2];
    median(values);
    mad(values);
    expect(values).toEqual([3, 1, 2]);
  });

  it('mad is the median distance from the median', () => {
    expect(mad([20000, 21000, 19000, 20000, 20500, 19500])).toBe(500);
    expect(mad([500, 500, 500])).toBe(0);
  });
});

describe('spread', () => {
  it('the worked example: 1.4826 x MAD is $7.41, 10% is $20.00, the floor is $5.00', () => {
    expect(spread([20000, 21000, 19000, 20000, 20500, 19500], 500)).toBe(2000);
  });

  it('identical values fall back to 10% of the median, or to the floor', () => {
    expect(spread(Array(6).fill(20000), 500)).toBe(2000);
    expect(spread(Array(10).fill(2000), 500)).toBe(500);
  });

  it('uses the MAD when it is the largest, rounded', () => {
    // median 10000, MAD 5000: 1.4826 x 5000 = 7413
    expect(spread([5000, 10000, 15000], 500)).toBe(7413);
  });
});

describe('near', () => {
  it('within 10% of the second amount', () => {
    expect(near(11000, 10000)).toBe(true);
    expect(near(11001, 10000)).toBe(false);
    expect(near(9000, 10000)).toBe(true);
    expect(near(8999, 10000)).toBe(false);
  });

  it('or within $1.00 for small amounts', () => {
    expect(near(600, 500)).toBe(true);
    expect(near(601, 500)).toBe(false);
  });
});

describe('confidence', () => {
  it.each([
    ['category-high', 3, 'low'],
    ['category-high', 4, 'medium'],
    ['category-high', 5, 'medium'],
    ['category-high', 6, 'high'],
    ['unusual-charge', 8, 'low'],
    ['unusual-charge', 14, 'low'],
    ['unusual-charge', 15, 'medium'],
    ['unusual-charge', 29, 'medium'],
    ['unusual-charge', 30, 'high'],
    ['recurring-price-up', 4, 'medium'],
    ['recurring-untracked', 3, 'low'],
    ['recurring-untracked', 5, 'medium'],
    ['recurring-untracked', 6, 'high'],
    ['possible-duplicate', 2, 'medium'],
    ['bill-upcoming', 0, 'certain'],
  ])('%s with %i is %s', (kind, count, expected) => {
    expect(level(kind, count, false)).toBe(expected);
  });

  it('noisy history goes down one level, never below low', () => {
    expect(level('category-high', 6, true)).toBe('medium');
    expect(level('unusual-charge', 15, true)).toBe('low');
    expect(level('category-high', 3, true)).toBe('low');
  });
});
