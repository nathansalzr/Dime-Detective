import { useState } from 'react';
import { useNavigate } from 'react-router';
import { api, ApiError } from '../api/client.js';
import ThemeOptions from '../components/ThemeOptions.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { applyTheme, loadTheme, saveTheme } from '../lib/themes.js';

const errorText = (err, fallback) => (err instanceof ApiError ? err.message : fallback);

// US-10 Settings: the account's own settings in one place. Profile (name), Appearance
// (theme, saved to the account so it follows the user to any browser), Security
// (change password) and Session (log out). Each section saves on its own.
export default function SettingsPage() {
  return (
    <div className="page settings">
      <h1>Settings</h1>
      <ProfileSection />
      <AppearanceSection />
      <SecuritySection />
      <SessionSection />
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

  async function choose(id) {
    // Apply right away and remember it in this browser, then save it to the account.
    // If the save fails, the theme still works here; only other browsers miss out.
    setThemeId(id);
    applyTheme(id);
    saveTheme(id);
    setStatus(null);
    try {
      await updateProfile({ theme: id });
      setStatus({ ok: 'Theme saved to your account.' });
    } catch {
      setStatus({ error: "Couldn't save it to your account, but your theme is on in this browser. Try again later." });
    }
  }

  return (
    <section className="card" aria-labelledby="appearance-heading">
      <h2 id="appearance-heading">Appearance</h2>
      <p className="muted">Your theme is saved to your account, so it follows you to any browser.</p>
      <ThemeOptions value={themeId} onChoose={choose} />
      <Status status={status} />
    </section>
  );
}

const PASSWORD_BYTES = (value) => new TextEncoder().encode(value).length;

function SecuritySection() {
  const empty = { currentPassword: '', newPassword: '', confirm: '' };
  const [form, setForm] = useState(empty);
  const [status, setStatus] = useState(null);
  const [saving, setSaving] = useState(false);

  const update = (event) => setForm((f) => ({ ...f, [event.target.name]: event.target.value }));

  // Same rules as sign-up and the server (8 to 72 characters; bcrypt reads 72 bytes).
  function validate() {
    if (form.currentPassword === '') return 'Enter your current password.';
    if (form.newPassword.length < 8 || PASSWORD_BYTES(form.newPassword) > 72) return 'New password must be 8 to 72 characters.';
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
      setStatus({ ok: 'Password changed.' });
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
        <label className="field">
          <span className="field__label">Current password</span>
          <input className="input" type="password" name="currentPassword" value={form.currentPassword} onChange={update} autoComplete="current-password" />
        </label>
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
            8 to 72 characters.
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
