import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router';
import { api } from '../api/client.js';
import ThemePicker from './ThemePicker.jsx';

// Shared frame for every signed-in page: header, the current page (<Outlet />), footer.
export default function Layout() {
  const [health, setHealth] = useState('checking…');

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
          </nav>
          <ThemePicker />
          {/* Placeholder: real logout comes with authentication (US-3, Sprint 2). */}
          <Link to="/login" className="btn btn--ghost">
            Log out
          </Link>
        </div>
      </header>

      <main className="app-main">
        <Outlet />
      </main>

      <footer className="app-footer">API status: {health}</footer>
    </div>
  );
}
