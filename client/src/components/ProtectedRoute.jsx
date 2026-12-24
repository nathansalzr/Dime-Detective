import { Navigate, Outlet, useLocation } from 'react-router';
import { useAuth } from '../context/AuthContext.jsx';
import { isSettingUp } from '../lib/onboarding.js';

// US-3 AC4: wraps every signed-in page. Logged-out visitors go to /login, which
// remembers where they were headed and sends them back after logging in.
export default function ProtectedRoute() {
  const { user, status, deleted } = useAuth();
  const location = useLocation();

  if (status === 'loading') {
    return (
      <p className="muted auth-loading" role="status">
        Loading…
      </p>
    );
  }

  if (!user && deleted) return <Navigate to="/account-deleted" replace />;
  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  // The dashboard is where everybody lands, so a new account starts the setup from there.
  // Every other page stays open to it.
  if (isSettingUp(user) && location.pathname === '/dashboard') return <Navigate to="/welcome" replace />;

  return <Outlet />;
}
