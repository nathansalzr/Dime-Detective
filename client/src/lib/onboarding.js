// The first-run guide: five setup steps on /welcome, then a tour of the real pages. The
// account remembers the stage that comes next (`user.onboarding`), so the guide goes on where
// it stopped on any device, and stays away once it is done.
// Must match ONBOARDING_STAGES in server/src/models/User.js (a server test checks).
export const SETUP_STEPS = ['look', 'transaction', 'budget', 'bill', 'goal'];
export const ONBOARDING_STAGES = [...SETUP_STEPS, 'tour', 'done'];

export const isSettingUp = (user) => SETUP_STEPS.includes(user?.onboarding);
export const isTouring = (user) => user?.onboarding === 'tour';

// The stage after a setup step: the next step, or the tour after the last one.
export const stageAfter = (step) => ONBOARDING_STAGES[ONBOARDING_STAGES.indexOf(step) + 1];
