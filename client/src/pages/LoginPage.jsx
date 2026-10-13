import { useNavigate } from 'react-router';

// UI-only login for Sprint 1: any input (or none) goes straight into the app.
// Real sign-in is US-3 (Sprint 2). Swap the body of handleSubmit for an
// api.post('/auth/login', ...) call then; the form itself can stay as is.
export default function LoginPage() {
  const navigate = useNavigate();

  function handleSubmit(event) {
    event.preventDefault();
    navigate('/dashboard');
  }

  return (
    <div className="login-page">
      <form className="card login-card" onSubmit={handleSubmit}>
        <h1 className="login-card__title">
          <span aria-hidden="true">🔍</span> Dime Detective
        </h1>
        <p className="muted">Follow the clues to where your money goes.</p>

        <label className="field">
          <span className="field__label">Email</span>
          <input className="input" type="email" name="email" autoComplete="email" placeholder="you@example.com" />
        </label>

        <label className="field">
          <span className="field__label">Password</span>
          <input className="input" type="password" name="password" autoComplete="current-password" />
        </label>

        <button type="submit" className="btn btn--primary btn--block">
          Log in
        </button>

        <p className="demo-note">Demo mode: any input logs you in. Accounts are coming in Sprint 2.</p>
      </form>
    </div>
  );
}
