import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useAuth } from '../context/AuthContext.jsx';
import AuthCard from '../components/AuthCard.jsx';
import LoggedInNotice from '../components/LoggedInNotice.jsx';
import { errorMessage } from '../lib/errorMessage.js';
import { isGoodLength, PASSWORD_HINT } from '../lib/passwords.js';
import { useLinkToken } from '../lib/useLinkToken.js';

// US-3 (T15) AC1, step 2: the link from the sign-up email opens this page. The link is only
// used up by the button, because some mail programs open links by themselves.
export default function FinishSignupPage() {
  const { user } = useAuth();
  const token = useLinkToken();
  const [busy, setBusy] = useState(false);

  if (!token) {
    return (
      <AuthCard>
        <p>This link is not complete. Open it again from the email, or ask for a new one.</p>
        <p className="auth-switch">
          <Link to="/signup">Ask for a new link</Link>
        </p>
      </AuthCard>
    );
  }

  // while busy, `user` is the account being made here
  if (user && !busy) return <LoggedInNotice />;
  return <SignupForm key={token} token={token} busy={busy} setBusy={setBusy} />;
}

function SignupForm({ token, busy, setBusy }) {
  const { finishSignup } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', password: '' });
  const [error, setError] = useState('');

  function update(event) {
    const { name, value } = event.target;
    setForm((f) => ({ ...f, [name]: value }));
  }

  function validate() {
    if (form.name.trim() === '') return 'Enter your name.';
    if (!isGoodLength(form.password)) return 'Password must be 15 to 72 characters.';
    return '';
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const message = validate();
    if (message) {
      setError(message);
      return;
    }

    setBusy(true);
    setError('');
    try {
      await finishSignup(token, form.name.trim(), form.password);
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setError(errorMessage(err, 'Could not create your account. Please try again.'));
      setBusy(false);
    }
  }

  return (
    <AuthCard onSubmit={handleSubmit}>
      <p>Choose a name and password to finish.</p>

      <label className="field">
        <span className="field__label">Name</span>
        <input className="input" name="name" autoComplete="name" maxLength={50} value={form.name} onChange={update} />
      </label>

      {/* the hint sits outside the <label> so it isn't read twice as part of the field's name */}
      <div className="field">
        <label className="field__label" htmlFor="signup-password">
          Password
        </label>
        <input
          id="signup-password"
          className="input"
          type="password"
          name="password"
          autoComplete="new-password"
          aria-describedby="password-hint"
          value={form.password}
          onChange={update}
        />
        <span id="password-hint" className="field__hint">
          {PASSWORD_HINT}
        </span>
      </div>

      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}

      <button type="submit" className="btn btn--primary btn--block" disabled={busy}>
        {busy ? 'Creating account…' : 'Create account'}
      </button>

      <p className="auth-switch">
        Link expired? <Link to="/signup">Ask for a new link</Link>
      </p>
    </AuthCard>
  );
}
