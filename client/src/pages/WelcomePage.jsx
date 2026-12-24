import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Navigate } from 'react-router';
import { ApiError } from '../api/client.js';
import AddBillForm from '../components/AddBillForm.jsx';
import AddBudgetForm, { thisMonth } from '../components/AddBudgetForm.jsx';
import AddTransactionForm from '../components/AddTransactionForm.jsx';
import CreateGoalForm from '../components/CreateGoalForm.jsx';
import MotionOptions from '../components/MotionOptions.jsx';
import ThemeOptions from '../components/ThemeOptions.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import GuideScene from '../guide3d/GuideScene.jsx';
import { isSettingUp, ONBOARDING_STAGES, SETUP_STEPS } from '../lib/onboarding.js';
import { applyTheme, getTheme, loadTheme, saveTheme } from '../lib/themes.js';
import '../styles/welcome.css';

const SLATS = Array.from({ length: 14 }, (_, i) => i);

// What each step shows: its 3D object, its words, and the form with the message after a save.
const STEPS = {
  look: {
    object: 'dime',
    title: (user) => `Welcome, ${user.name}`,
    text: 'Dime Detective keeps your income, spending, bills and savings goals in one place, so you can see where your money goes. Setup takes a couple of minutes.',
  },
  transaction: {
    object: 'coins',
    title: () => 'Log your first clue',
    text: 'Add something you earned or spent, because your totals and charts are built from these records.',
    added: 'Transaction added.',
    form: (onAdded) => <AddTransactionForm onAdded={onAdded} />,
  },
  budget: {
    object: 'budget',
    title: () => 'Set a budget',
    text: 'Pick a category and a limit for this month, and you can see how much of it is left.',
    added: 'Budget added.',
    form: (onAdded) => <AddBudgetForm period={thisMonth()} onAdded={onAdded} />,
  },
  bill: {
    object: 'calendar',
    title: () => 'Add a bill',
    text: 'Put in a bill that comes back, like rent or your phone, and you can see when it is due next.',
    added: 'Bill added.',
    form: (onAdded) => <AddBillForm onAdded={onAdded} />,
  },
  goal: {
    object: 'goal',
    title: () => 'Name a savings goal',
    text: 'Choose something to save for, and you can see how close you are.',
    added: 'Goal added.',
    form: (onAdded) => <CreateGoalForm onAdded={onAdded} />,
  },
};

// The setup of a new account: one step at a time, beside a 3D object. The account remembers
// the step (`user.onboarding`), so a refresh or another device goes on at the same place.
// Once the steps are over this page leads to the dashboard, where the tour starts.
export default function WelcomePage() {
  const { user, setOnboarding } = useAuth();
  const step = user?.onboarding;
  const [message, setMessage] = useState('');
  const [goingBack, setGoingBack] = useState(false);
  const [savingTheme, setSavingTheme] = useState(false);
  const heading = useRef(null);
  const shown = useRef(step);

  // Settings also opens this page, scrolled down.
  useLayoutEffect(() => {
    document.documentElement.scrollTop = 0;
  }, []);

  // A new step starts at the top, with the keyboard on its heading. Not on the first one: the
  // page has only just opened.
  useEffect(() => {
    if (shown.current === step) return;
    shown.current = step;
    document.documentElement.scrollTop = 0;
    heading.current?.focus({ preventScroll: true });
  }, [step]);

  if (!isSettingUp(user)) return <Navigate to="/dashboard" replace />;

  const index = SETUP_STEPS.indexOf(step);
  const { object, title, text, added, form } = STEPS[step];

  function goTo(stage, news = '') {
    setGoingBack(ONBOARDING_STAGES.indexOf(stage) < index);
    setMessage(news);
    setOnboarding(stage);
  }

  const next = (news) => goTo(ONBOARDING_STAGES[index + 1], news);

  // Moving on right after the save means a refresh can't add the same record again.
  function handleAdded() {
    if (shown.current === step) next(added);
    // a slow save, and they already went to another step: tell them, but leave them there
    else setMessage(added);
  }

  return (
    <main className="welcome">
      <div className="blinds" aria-hidden="true">
        {SLATS.map((slat) => (
          <span key={slat} className="blinds__slat" style={{ '--i': slat }} />
        ))}
      </div>

      <div className="welcome__scene">
        <GuideScene object={object} />
      </div>

      <div className="welcome__panel">
        {/* always here, also when empty: screen readers only read out changes to what they know */}
        <p className="welcome__status" role="status">
          {message}
        </p>

        {/* the key makes every step a new card, so it arrives like one */}
        <section key={step} className="card welcome__card" data-back={goingBack || undefined} aria-labelledby="welcome-heading">
          <div className="welcome__top">
            <span id="welcome-progress">
              Step {index + 1} of {SETUP_STEPS.length}
            </span>
            <button type="button" className="btn btn--ghost btn--small" onClick={() => goTo('done')} disabled={savingTheme}>
              Skip setup
            </button>
          </div>
          <div className="welcome__bar" aria-hidden="true">
            {SETUP_STEPS.map((id, i) => (
              <span key={id} className={i <= index ? 'welcome__mark welcome__mark--on' : 'welcome__mark'} />
            ))}
          </div>

          <h1 id="welcome-heading" ref={heading} tabIndex={-1} aria-describedby="welcome-progress">
            {title(user)}
          </h1>
          <p>{text}</p>

          {form ? form(handleAdded) : <LookOptions saving={savingTheme} setSaving={setSavingTheme} onMessage={setMessage} />}

          <div className="welcome__nav">
            {index > 0 && (
              <button type="button" className="btn btn--ghost" onClick={() => goTo(SETUP_STEPS[index - 1])}>
                Back
              </button>
            )}
            {form ? (
              <button type="button" className="btn btn--ghost" onClick={() => next()}>
                Skip this step
              </button>
            ) : (
              <button type="button" className="btn btn--primary" onClick={() => next()} disabled={savingTheme}>
                Next
              </button>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}

// Motion and theme, as in Settings > Appearance. While a theme is being saved nobody can leave
// the step (`saving`): the answer holds the whole account, so a late one could bring this step back.
function LookOptions({ saving, setSaving, onMessage }) {
  const { user, updateProfile } = useAuth();
  const [themeId, setThemeId] = useState(() => user.theme ?? loadTheme());
  const [error, setError] = useState('');

  async function choose(id) {
    const before = themeId;
    setThemeId(id);
    applyTheme(id); // see it right away
    setSaving(true);
    setError('');
    onMessage('');
    try {
      // the step goes along, in case the account hasn't heard yet that they came back to it
      await updateProfile({ theme: id, onboarding: 'look' });
      saveTheme(id);
      onMessage('Theme saved to your account.');
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return; // session ended: the app goes to login
      setThemeId(before);
      applyTheme(before);
      saveTheme(before);
      setError(`Couldn't save your theme, so it's back to ${getTheme(before).label}. You can go on and pick one later in Settings.`);
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <MotionOptions />
      <h2 className="welcome__subhead">Theme</h2>
      <ThemeOptions value={themeId} onChoose={choose} disabled={saving} />
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
      <p className="field__hint">You can change both later in Settings.</p>
    </>
  );
}
