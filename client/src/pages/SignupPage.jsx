import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';
import { ApiError } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import AuthCard from '../components/AuthCard.jsx';
import { isGoodLength, PASSWORD_HINT } from '../lib/passwords.js';

// Same basic shape the server checks; the server has the final say (docs/API.md).
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// US-3 (T15) AC1: create an account with name, email and password. Signing up
// also logs the user in, so they land straight on the dashboard.
export default function SignupPage() {
  const { user, signup } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to="/dashboard" replace />;

  function update(event) {
    const { name, value } = event.target;
    setForm((f) => ({ ...f, [name]: value }));
  }

  function validate() {
    if (form.name.trim() === '') return 'Enter your name.';
    if (!EMAIL_PATTERN.test(form.email.trim())) return 'Enter a valid email address.';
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
      await signup(form.name.trim(), form.email.trim(), form.password);
      navigate('/dashboard', { replace: true });
    } catch (err) {
      // e.g. 409 "An account with this email already exists"
      setError(err instanceof ApiError && err.status < 500 ? err.message : 'Could not create your account. Please try again.');
      setBusy(false);
    }
  }

  return (
    <AuthCard onSubmit={handleSubmit}>
      <label className="field">
        <span className="field__label">Name</span>
        <input className="input" name="name" autoComplete="name" maxLength={50} value={form.name} onChange={update} />
      </label>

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
        Already have an account? <Link to="/login">Log in</Link>
      </p>
    </AuthCard>
  );
}
