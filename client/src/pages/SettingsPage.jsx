import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { api, ApiError } from '../api/client.js';
import MotionOptions from '../components/MotionOptions.jsx';
import ThemeOptions from '../components/ThemeOptions.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { errorMessage } from '../lib/errorMessage.js';
import { isGoodLength, PASSWORD_HINT } from '../lib/passwords.js';
import { applyTheme, getTheme, loadTheme, saveTheme } from '../lib/themes.js';

const errorText = (err, fallback) => (err instanceof ApiError ? err.message : fallback);

// US-10 Settings: the account's own settings in one place. Profile (name), Appearance
// (theme, saved to the account so it follows the user to any browser), Security
// (change password), Setup and tour (see the first-run guide again), Session (log out) and
// Delete account. Each section saves on its own.
export default function SettingsPage() {
  return (
    <div className="page settings">
      <h1>Settings</h1>
      <ProfileSection />
      <AppearanceSection />
      <SecuritySection />
      <GuideSection />
      <SessionSection />
      <DeleteSection />
    </div>
  );
}

// One status line under a section: a green "saved" note or a red error.
function Status({ status }) {
  if (!status) return null;
  return status.error ? (
    <p className="error-text" role="alert">
      {status.error}
    </p>
  ) : (
    <p className="settings__saved" role="status">
      {status.ok}
    </p>
  );
}

function ProfileSection() {
  const { user, updateProfile } = useAuth();
  const [name, setName] = useState(user.name);
  const [status, setStatus] = useState(null);
  const [saving, setSaving] = useState(false);

  async function save(event) {
    event.preventDefault();
    const clean = name.trim();
    if (clean === '') return setStatus({ error: 'Name is required.' });
    setSaving(true);
    setStatus(null);
    try {
      await updateProfile({ name: clean });
      setStatus({ ok: 'Name saved.' });
    } catch (err) {
      setStatus({ error: errorText(err, 'Could not save. Please try again.') });
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="card" aria-labelledby="profile-heading">
      <h2 id="profile-heading">Profile</h2>
      <form className="settings__form" onSubmit={save} noValidate>
        <label className="field">
          <span className="field__label">Name</span>
          <input className="input" maxLength={50} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
        </label>
        <div className="field">
          <label className="field__label" htmlFor="settings-email">
            Email
          </label>
          <input id="settings-email" className="input" value={user.email} readOnly aria-describedby="email-hint" />
          <span className="field__hint" id="email-hint">
            Your email is your login and can't be changed here.
          </span>
        </div>
        <div className="settings__actions">
          <button type="submit" className="btn btn--primary" disabled={saving}>
            {saving ? 'Saving…' : 'Save name'}
          </button>
        </div>
      </form>
      <Status status={status} />
    </section>
  );
}

function AppearanceSection() {
  const { user, updateProfile } = useAuth();
  // the account's theme if one is saved, otherwise what this browser is using
  const [themeId, setThemeId] = useState(() => user.theme ?? loadTheme());
  const [status, setStatus] = useState(null);
  // one save at a time: the choices are disabled until the account answers, so two quick
  // clicks can't race and leave the page and the account on different themes
  const [saving, setSaving] = useState(false);

  async function choose(id) {
    const before = themeId;
    // Preview it right away, then save it to the account.
    setThemeId(id);
    applyTheme(id);
    setSaving(true);
    setStatus(null);
    try {
      await updateProfile({ theme: id });
      saveTheme(id);
      setStatus({ ok: 'Theme saved to your account.' });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return; // session ended: the app goes to login
      // Not saved, so go back everywhere (page and this browser). Otherwise the next
      // reload would bring the account's theme back anyway and the message would be wrong.
      setThemeId(before);
      applyTheme(before);
      saveTheme(before);
      setStatus({ error: `Couldn't save your theme, so it's back to ${getTheme(before).label}. Try again in a moment.` });
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="card" aria-labelledby="appearance-heading">
      <h2 id="appearance-heading">Appearance</h2>
      <p className="muted">
        {user.theme
          ? 'Your theme is saved to your account, so it follows you to any browser.'
          : 'Not saved to your account yet. Pick a theme to save it, so it follows you to any browser.'}
      </p>
      <ThemeOptions value={themeId} onChoose={choose} disabled={saving} />
      <Status status={status} />
      <MotionOptions />
      <p className="field__hint">Saved in this browser only.</p>
    </section>
  );
}

function SecuritySection() {
  const empty = { currentPassword: '', newPassword: '', confirm: '' };
  const [form, setForm] = useState(empty);
  const [status, setStatus] = useState(null);
  const [saving, setSaving] = useState(false);

  const update = (event) => setForm((f) => ({ ...f, [event.target.name]: event.target.value }));

  function validate() {
    if (form.currentPassword === '') return 'Enter your current password.';
    if (!isGoodLength(form.newPassword)) return 'New password must be 15 to 72 characters.';
    if (form.newPassword !== form.confirm) return 'The new passwords don’t match.';
    return '';
  }

  async function save(event) {
    event.preventDefault();
    const message = validate();
    if (message) return setStatus({ error: message });
    setSaving(true);
    setStatus(null);
    try {
      await api.post('/auth/me/password', { currentPassword: form.currentPassword, newPassword: form.newPassword });
      setForm(empty); // never leave passwords sitting in the form
      setStatus({ ok: 'Password changed. Other browsers were logged out.' });
    } catch (err) {
      setStatus({ error: errorText(err, 'Could not change your password. Please try again.') });
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="card" aria-labelledby="security-heading">
      <h2 id="security-heading">Security</h2>
      <form className="settings__form" onSubmit={save} noValidate>
        <div className="field">
          <label className="field__label" htmlFor="settings-current-password">
            Current password
          </label>
          <input
            id="settings-current-password"
            className="input"
            type="password"
            name="currentPassword"
            value={form.currentPassword}
            onChange={update}
            autoComplete="current-password"
            aria-describedby="forgot-hint"
          />
          <span className="field__hint" id="forgot-hint">
            Forgot it? Log out, then choose “Forgot your password?” on the login page.
          </span>
        </div>
        <div className="field">
          <label className="field__label" htmlFor="settings-new-password">
            New password
          </label>
          <input
            id="settings-new-password"
            className="input"
            type="password"
            name="newPassword"
            value={form.newPassword}
            onChange={update}
            autoComplete="new-password"
            aria-describedby="new-password-hint"
          />
          <span className="field__hint" id="new-password-hint">
            {PASSWORD_HINT}
          </span>
        </div>
        <label className="field">
          <span className="field__label">Confirm new password</span>
          <input className="input" type="password" name="confirm" value={form.confirm} onChange={update} autoComplete="new-password" />
        </label>
        <div className="settings__actions">
          <button type="submit" className="btn btn--primary" disabled={saving}>
            {saving ? 'Changing…' : 'Change password'}
          </button>
        </div>
      </form>
      <Status status={status} />
    </section>
  );
}

// The first-run guide again (lib/onboarding.js). Layout starts the tour when the stage changes.
function GuideSection() {
  const { setOnboarding } = useAuth();
  const navigate = useNavigate();

  function runSetup() {
    setOnboarding('look');
    navigate('/welcome');
  }

  return (
    <section className="card" aria-labelledby="guide-heading" data-tour="settings">
      <h2 id="guide-heading">Setup and tour</h2>
      <p className="muted">Walk the office again whenever you like. Nothing you already added is removed.</p>
      <div className="settings__actions" style={{ flexWrap: 'wrap' }}>
        <button type="button" className="btn btn--primary" onClick={() => setOnboarding('tour')}>
          Take the tour
        </button>
        <button type="button" className="btn btn--ghost" onClick={runSetup}>
          Run setup again
        </button>
      </div>
    </section>
  );
}

function SessionSection() {
  const { logout } = useAuth();
  const navigate = useNavigate();

  async function handleLogout() {
    try {
      await logout();
    } finally {
      navigate('/login', { replace: true });
    }
  }

  return (
    <section className="card" aria-labelledby="session-heading">
      <h2 id="session-heading">Session</h2>
      <p className="muted">Log out of Dime Detective on this browser.</p>
      <button type="button" className="btn btn--ghost" onClick={handleLogout}>
        Log out
      </button>
    </section>
  );
}

function DeleteSection() {
  const { deleteAccount } = useAuth();
  const [password, setPassword] = useState('');
  const [status, setStatus] = useState(null);
  const [deleting, setDeleting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    if (password === '') return setStatus({ error: 'Enter your password.' });
    setDeleting(true);
    setStatus(null);
    try {
      await deleteAccount(password); // ProtectedRoute then leaves this page
    } catch (err) {
      setStatus({ error: errorMessage(err, 'Something went wrong. Log in again and check whether your account is still there.') });
      setPassword('');
      setDeleting(false);
    }
  }

  return (
    <section className="card" aria-labelledby="delete-heading">
      <h2 id="delete-heading">Delete account</h2>
      <p className="muted">
        This deletes your account and everything in it: transactions, budgets, goals, bills and answers. It can’t be undone. See{' '}
        <Link to="/privacy">Privacy</Link>.
      </p>
      <form className="settings__form" onSubmit={handleSubmit} noValidate>
        <label className="field">
          <span className="field__label">Your password</span>
          <input
            className="input"
            type="password"
            name="deletePassword"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="current-password"
          />
        </label>
        <div className="settings__actions">
          <button type="submit" className="btn btn--danger" disabled={deleting}>
            {deleting ? 'Deleting…' : 'Delete my account'}
          </button>
        </div>
      </form>
      <Status status={status} />
    </section>
  );
}
