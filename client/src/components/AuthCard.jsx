// Shared frame for the login and sign-up pages: centered card, app name, tagline.
export default function AuthCard({ onSubmit, children }) {
  return (
    <div className="login-page">
      <form className="card login-card" onSubmit={onSubmit} noValidate>
        <h1 className="login-card__title">
          <span aria-hidden="true">🔍</span> Dime Detective
        </h1>
        <p className="muted">Follow the clues to where your money goes.</p>
        {children}
      </form>
    </div>
  );
}
