import { describe, expect, it } from 'vitest';
import { isGoodLength } from './passwords.js';

describe('isGoodLength', () => {
  it.each([
    ['x'.repeat(14), false],
    ['x'.repeat(15), true],
    ['x'.repeat(72), true],
    ['x'.repeat(73), false],
    ['🔍'.repeat(14), false], // 14 characters, although JavaScript counts 28
    ['é'.repeat(37), false], // 74 bytes, more than bcrypt reads
  ])('%s: %s', (password, good) => {
    expect(isGoodLength(password)).toBe(good);
  });
});
