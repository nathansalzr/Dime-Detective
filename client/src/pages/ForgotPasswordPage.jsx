import { useState } from 'react';
import { Link, Navigate } from 'react-router';
import { api } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import AuthCard from '../components/AuthCard.jsx';
import BotCheck from '../components/BotCheck.jsx';
import { STILL_CHECKING, useBotCheck } from '../hooks/useBotCheck.js';
import { errorMessage } from '../lib/errorMessage.js';
import { focusOnShow } from '../lib/focusOnShow.js';

// Sends a link that opens ResetPasswordPage. Like at sign-up, the answer never says whether
// the address has an account.
export default function ForgotPasswordPage() {
  const { user } = useAuth();
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [status, setStatus] = useState('ready'); // ready, busy or sent
  const botCheck = useBotCheck();

  if (user) return <Navigate to="/settings" replace />; // it says to log out first if the password is forgotten

  async function handleSubmit(event) {
    event.preventDefault();
    if (email.trim() === '') {
      setError('Enter your email.');
      return;
    }
    if (botCheck.waiting) {
      setError(STILL_CHECKING);
      return;
    }

    setStatus('busy');
    setError('');
    try {
      await api.post('/auth/password/forgot', { email: email.trim(), botToken: botCheck.token });
      setStatus('sent');
    } catch (err) {
      setError(errorMessage(err, 'Could not send the link. Please try again.'));
      setStatus('ready');
      botCheck.restart();
    }
  }

  if (status === 'sent') {
    return (
      <AuthCard>
        <h2 tabIndex={-1} ref={focusOnShow}>
          Check your email
        </h2>
        <p>If {email.trim()} has an account, we sent a link to it. Open it to choose a new password. It works for 30 minutes.</p>
        <p className="muted">Nothing there? Look in your spam folder, or check that this is the address you signed up with.</p>
        <p className="auth-switch">
          <Link to="/login">Back to login</Link>
        </p>
      </AuthCard>
    );
  }

  return (
    <AuthCard onSubmit={handleSubmit}>
      <p>Enter your email and we send you a link to choose a new password.</p>
      <label className="field">
        <span className="field__label">Email</span>
        <input
          className="input"
          type="email"
          name="email"
          autoComplete="email"
          placeholder="you@example.com"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
      </label>
      <BotCheck {...botCheck.widget} />
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
      <button type="submit" className="btn btn--primary btn--block" disabled={status === 'busy'}>
        {status === 'busy' ? 'Sending…' : 'Send me a link'}
      </button>
      <p className="auth-switch">
        <Link to="/login">Back to login</Link>
      </p>
    </AuthCard>
  );
}
