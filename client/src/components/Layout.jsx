import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router';
import { api } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import ThemePicker from './ThemePicker.jsx';

// Shared frame for every signed-in page: header, the current page (<Outlet />), footer.
export default function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [health, setHealth] = useState('checking…');

  // US-3 AC3: end the session on the server, then go back to the login page.
  async function handleLogout() {
    try {
      await logout();
    } finally {
      navigate('/login', { replace: true });
    }
  }

  useEffect(() => {
    api
      .get('/health')
      .then((data) => setHealth(data.status))
      .catch(() => setHealth('unreachable'));
  }, []);

  return (
    <div className="app">
      <header className="app-header">
        <div className="app-header__inner">
          <Link to="/dashboard" className="brand">
            <span aria-hidden="true">🔍</span> Dime Detective
          </Link>
          <nav className="app-nav" aria-label="Main">
            <NavLink to="/dashboard">Dashboard</NavLink>
            <NavLink to="/transactions">Transactions</NavLink>
            <NavLink to="/budgets">Budgets</NavLink>
            <NavLink to="/goals">Savings Goals</NavLink>
            <NavLink to="/bills">Bills</NavLink>
          </nav>
          <ThemePicker />
          <span className="app-header__user">Hi, {user.name}</span>
          <button type="button" className="btn btn--ghost" onClick={handleLogout}>
            Log out
          </button>
        </div>
      </header>

      <main className="app-main">
        <Outlet />
      </main>

      <footer className="app-footer">API status: {health}</footer>
    </div>
  );
}
