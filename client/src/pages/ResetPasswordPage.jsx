import { useState } from 'react';
import { Link } from 'react-router';
import { api } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import AuthCard from '../components/AuthCard.jsx';
import LoggedInNotice from '../components/LoggedInNotice.jsx';
import PasswordInput from '../components/PasswordInput.jsx';
import { errorMessage } from '../lib/errorMessage.js';
import { focusOnShow } from '../lib/focusOnShow.js';
import { isGoodLength } from '../lib/passwords.js';
import { useLinkToken } from '../lib/useLinkToken.js';

// The link from the "forgot password" email opens this page. Only the button uses it up.
export default function ResetPasswordPage() {
  const { user, status } = useAuth();
  const token = useLinkToken();
  if (status === 'loading') return <AuthCard />; // until it's known whether someone is logged in
  if (user && token) return <LoggedInNotice />;
  return <ResetForm key={token} token={token} />;
}

function ResetForm({ token }) {
  const [form, setForm] = useState({ password: '', confirm: '' });
  const [error, setError] = useState('');
  const [status, setStatus] = useState('ready'); // ready, busy or done

  const newLink = <Link to="/forgot-password">Ask for a new link</Link>;

  function update(event) {
    const { name, value } = event.target;
    setForm((f) => ({ ...f, [name]: value }));
  }

  function validate() {
    if (!isGoodLength(form.password)) return 'Password must be 15 to 72 characters.';
    if (form.password !== form.confirm) return 'The new passwords don’t match.';
    return '';
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const message = validate();
    setError(message);
    if (message) return;

    setStatus('busy');
    try {
      await api.post('/auth/password/reset', { token, password: form.password });
      setStatus('done');
    } catch (err) {
      setError(errorMessage(err, 'Could not change your password. Please try again.'));
      setStatus('ready');
    }
  }

  if (status === 'done') {
    return (
      <AuthCard>
        <p tabIndex={-1} ref={focusOnShow}>
          Your password was changed, and every browser was logged out.
        </p>
        <Link className="btn btn--primary btn--block" to="/login">
          Log in
        </Link>
      </AuthCard>
    );
  }

  if (!token) {
    return (
      <AuthCard>
        <p>This link is not complete. Open it again from the email, or ask for a new one.</p>
        <p className="auth-switch">{newLink}</p>
      </AuthCard>
    );
  }

  return (
    <AuthCard onSubmit={handleSubmit}>
      <PasswordInput id="new-password" label="New password" name="password" hint value={form.password} onChange={update} />
      <PasswordInput id="confirm-password" label="Confirm new password" name="confirm" value={form.confirm} onChange={update} />
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
      <button type="submit" className="btn btn--primary btn--block" disabled={status === 'busy'}>
        {status === 'busy' ? 'Changing…' : 'Change password'}
      </button>
      <p className="auth-switch">Link expired? {newLink}</p>
    </AuthCard>
  );
}
