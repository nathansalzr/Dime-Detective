import { useState } from 'react';
import { Link } from 'react-router';
import { api } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import AuthCard from '../components/AuthCard.jsx';
import LoggedInNotice from '../components/LoggedInNotice.jsx';
import { errorMessage } from '../lib/errorMessage.js';
import { focusOnShow } from '../lib/focusOnShow.js';
import { useLinkToken } from '../lib/useLinkToken.js';

// For accounts from before emails were verified: login sends a link that opens this page.
// Like at sign-up, only the button uses the link.
export default function VerifyEmailPage() {
  const { user, status } = useAuth();
  const token = useLinkToken();
  if (status === 'loading') return <AuthCard />; // until it's known whether someone is logged in
  if (user && token) return <LoggedInNotice />;
  return <VerifyForm key={token} token={token} />;
}

function VerifyForm({ token }) {
  const [error, setError] = useState('');
  const [status, setStatus] = useState('ready'); // ready, busy or done

  async function handleSubmit(event) {
    event.preventDefault();
    setStatus('busy');
    setError('');
    try {
      await api.post('/auth/verify', { token });
      setStatus('done');
    } catch (err) {
      setError(errorMessage(err, 'Could not verify your email. Please try again.'));
      setStatus('ready');
    }
  }

  if (status === 'done') {
    return (
      <AuthCard>
        <p tabIndex={-1} ref={focusOnShow}>
          Your email is verified.
        </p>
        <Link className="btn btn--primary btn--block" to="/login">
          Log in
        </Link>
      </AuthCard>
    );
  }

  return (
    <AuthCard onSubmit={handleSubmit}>
      {token ? (
        <>
          <p>Press the button to confirm that this email address is yours.</p>
          {error && (
            <p className="error-text" role="alert">
              {error}
            </p>
          )}
          <button type="submit" className="btn btn--primary btn--block" disabled={status === 'busy'}>
            {status === 'busy' ? 'Verifying…' : 'Verify my email'}
          </button>
        </>
      ) : (
        <p>This link is not complete. Open it again from the email.</p>
      )}
      <p className="auth-switch">
        Need a new link? <Link to="/login">Log in</Link> and we send one.
      </p>
    </AuthCard>
  );
}
