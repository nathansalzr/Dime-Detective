import Coin from './Coin.jsx';
import { pointerTilt } from '../lib/pointerTilt.js';

const SLATS = Array.from({ length: 14 }, (_, i) => i);

// Shared frame for the login and sign-up pages: a dark office whose blinds open on the
// street light outside, the app name with its dime, and the form.
export default function AuthCard({ onSubmit, children }) {
  return (
    <div className="login-page" {...pointerTilt}>
      <div className="blinds" aria-hidden="true">
        {SLATS.map((slat) => (
          <span key={slat} className="blinds__slat" style={{ '--i': slat }} />
        ))}
      </div>
      <div className="login-scene">
        <header className="login-hero">
          <Coin />
          <h1 className="login-hero__title">Dime Detective</h1>
          <p>Follow the clues to where your money goes.</p>
        </header>
        <form className="card login-card" onSubmit={onSubmit} noValidate>
          {children}
        </form>
      </div>
    </div>
  );
}
