import { Link, Navigate } from 'react-router';
import { useAuth } from '../context/AuthContext.jsx';
import AuthCard from '../components/AuthCard.jsx';
import { focusOnShow } from '../lib/focusOnShow.js';

export default function AccountDeletedPage() {
  const { user, status } = useAuth();
  if (status === 'loading') return <AuthCard />;
  // someone logged in afterwards and pressed Back
  if (user) return <Navigate to="/dashboard" replace />;

  return (
    <AuthCard>
      <p tabIndex={-1} ref={focusOnShow}>
        Your account was deleted, with everything in it.
      </p>
      <p className="auth-switch">
        <Link to="/login">Back to login</Link>
      </p>
    </AuthCard>
  );
}
