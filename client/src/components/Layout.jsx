import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate, useNavigationType } from 'react-router';
import { api } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import MainMenu from './MainMenu.jsx';

const LINKS = [
  { to: '/dashboard', label: 'Dashboard' },
  { to: '/transactions', label: 'Transactions' },
  { to: '/budgets', label: 'Budgets' },
  { to: '/goals', label: 'Savings Goals' },
  { to: '/bills', label: 'Bills' },
  { to: '/settings', label: 'Settings' },
];

// Shared frame for every signed-in page: header, the current page (<Outlet />), footer.
// Wide screens show the links in the header; the menu has them on every screen.
export default function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const navigationType = useNavigationType();
  const [health, setHealth] = useState('checking…');
  const [menuOpen, setMenuOpen] = useState(false);
  const closeMenu = useCallback(() => setMenuOpen(false), []);
  const mainRef = useRef(null);
  const shownPath = useRef(pathname);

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

  // A link opens the new page at its top, with the keyboard there too. Back and Forward
  // keep the place the browser remembers.
  useEffect(() => {
    if (shownPath.current === pathname) return;
    shownPath.current = pathname;
    if (navigationType === 'POP') return;
    document.documentElement.scrollTop = 0;
    mainRef.current.focus({ preventScroll: true });
  }, [pathname, navigationType]);

  return (
    <div className="stage">
      <div className="app">
        <header className="app-header">
          <div className="app-header__inner">
            <Link to="/dashboard" className="brand">
              <span aria-hidden="true">🔍</span> Dime Detective
            </Link>
            <nav className="app-nav" aria-label="Main">
              {LINKS.map(({ to, label }) => (
                <NavLink key={to} to={to}>
                  {label}
                </NavLink>
              ))}
            </nav>
            <span className="app-header__user">Hi, {user.name}</span>
            <button type="button" className="btn btn--ghost app-header__logout" onClick={handleLogout}>
              Log out
            </button>
          </div>
          <button type="button" className="menu-button" aria-haspopup="dialog" aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}>
            <span className="menu-button__bars" aria-hidden="true" />
            Menu
          </button>
        </header>

        <main className="app-main" ref={mainRef} tabIndex={-1}>
          <Outlet />
        </main>

        <footer className="app-footer">API status: {health}</footer>
      </div>
      <MainMenu open={menuOpen} onClose={closeMenu} links={LINKS} userName={user.name} onLogout={handleLogout} />
    </div>
  );
}
