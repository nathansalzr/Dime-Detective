import { describe, it, expect } from 'vitest';
import { isSettingUp, ONBOARDING_STAGES, SETUP_STEPS } from './onboarding.js';

describe('the stages of the first-run guide', () => {
  it('are the setup steps, then the tour, then done', () => {
    expect(ONBOARDING_STAGES).toEqual(['look', 'transaction', 'budget', 'bill', 'goal', 'tour', 'done']);
  });

  it.each(SETUP_STEPS)('%s is part of the setup', (onboarding) => {
    expect(isSettingUp({ onboarding })).toBe(true);
  });

  it.each([null, {}, { onboarding: 'tour' }, { onboarding: 'done' }, { onboarding: 'nonsense' }])('%o is not setting up', (user) => {
    expect(isSettingUp(user)).toBe(false);
  });
});
