import { useAuth } from '../context/AuthContext.jsx';
import AuthCard from './AuthCard.jsx';

// For a link from an email that is opened in a browser where someone is already logged in.
// Without it, a new account would quietly take the place of the other one.
export default function LoggedInNotice() {
  const { user, logout } = useAuth();

  function handleSubmit(event) {
    event.preventDefault();
    logout().catch(() => {}); // this browser acts logged out either way
  }

  return (
    <AuthCard onSubmit={handleSubmit}>
      <p>You are logged in as {user.name}. This link is for another account.</p>
      <button type="submit" className="btn btn--primary btn--block">
        Log out and continue
      </button>
    </AuthCard>
  );
}
