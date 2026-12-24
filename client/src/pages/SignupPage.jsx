import { useState } from 'react';
import { Link, Navigate } from 'react-router';
import { api } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import AuthCard from '../components/AuthCard.jsx';
import { errorMessage } from '../lib/errorMessage.js';
import { focusOnShow } from '../lib/focusOnShow.js';

// Same basic shape the server checks; the server has the final say (docs/API.md).
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// US-3 (T15) AC1, step 1: an email address. The link sent to it opens FinishSignupPage,
// where the name and password are chosen. The answer is the same for an address that
// already has an account, so this page never says whether one exists.
export default function SignupPage() {
  const { user } = useAuth();
  const [form, setForm] = useState({ email: '', inviteCode: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [timesSent, setTimesSent] = useState(0);

  if (user) return <Navigate to="/dashboard" replace />;

  function update(event) {
    const { name, value } = event.target;
    setForm((f) => ({ ...f, [name]: value }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const email = form.email.trim();
    if (!EMAIL_PATTERN.test(email)) {
      setError('Enter a valid email address.');
      return;
    }

    setBusy(true);
    setError('');
    try {
      await api.post('/auth/signup/start', { email, inviteCode: form.inviteCode.trim() });
      setTimesSent((n) => n + 1);
    } catch (err) {
      setError(errorMessage(err, 'Could not send the link. Please try again.'));
    } finally {
      setBusy(false);
    }
  }

  const alert = error && (
    <p className="error-text" role="alert">
      {error}
    </p>
  );

  if (timesSent > 0) {
    return (
      <AuthCard onSubmit={handleSubmit}>
        <h2 tabIndex={-1} ref={focusOnShow}>
          Check your email
        </h2>
        <p>
          We sent a link to <strong>{form.email.trim()}</strong>. Open it to choose your name and password. It works for 24 hours.
        </p>
        <p className="muted">Nothing there? Look in your spam folder, or wait a minute and send it again.</p>
        {timesSent > 1 && !error && <p role="status">Sent again.</p>}
        {alert}
        <button type="submit" className="btn btn--block" disabled={busy}>
          {busy ? 'Sending…' : 'Send it again'}
        </button>
        <button type="button" className="btn btn--block" onClick={() => setTimesSent(0)}>
          Use a different address
        </button>
        <p className="auth-switch">
          <Link to="/login">Back to login</Link>
        </p>
      </AuthCard>
    );
  }

  return (
    <AuthCard onSubmit={handleSubmit}>
      <label className="field">
        <span className="field__label">Email</span>
        <input
          className="input"
          type="email"
          name="email"
          autoComplete="email"
          placeholder="you@example.com"
          value={form.email}
          onChange={update}
        />
      </label>

      <div className="field">
        <label className="field__label" htmlFor="invite-code">
          Invite code
        </label>
        <input
          id="invite-code"
          className="input"
          name="inviteCode"
          autoComplete="off"
          aria-describedby="invite-hint"
          value={form.inviteCode}
          onChange={update}
        />
        <span id="invite-hint" className="field__hint">
          From the person who invited you.
        </span>
      </div>

      {alert}

      <button type="submit" className="btn btn--primary btn--block" disabled={busy}>
        {busy ? 'Sending…' : 'Send me a link'}
      </button>

      <p className="auth-switch">
        Already have an account? <Link to="/login">Log in</Link>
      </p>
      <p className="auth-switch">
        What happens to your data: <Link to="/privacy">Privacy</Link>
      </p>
    </AuthCard>
  );
}
