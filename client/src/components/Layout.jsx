import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate, useNavigationType } from 'react-router';
import { api } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { pointerTilt } from '../lib/pointerTilt.js';
import Coin from './Coin.jsx';
import MainMenu from './MainMenu.jsx';
import NavIcon from './NavIcon.jsx';

const LINKS = [
  { to: '/dashboard', label: 'Dashboard', icon: 'dashboard' },
  { to: '/transactions', label: 'Transactions', icon: 'transactions' },
  { to: '/budgets', label: 'Budgets', icon: 'budgets' },
  { to: '/goals', label: 'Savings Goals', icon: 'goals' },
  { to: '/bills', label: 'Bills', icon: 'bills' },
  { to: '/settings', label: 'Settings', icon: 'settings' },
];

// Shared frame for every signed-in page: header, the current page (<Outlet />), footer.
// The header is for moving between pages: one tab each, on anything wider than a phone. The
// menu is for everything, on every screen: all pages, the Motion setting and the account.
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
    // a page still swinging back from the menu now turns around the top part
    document.documentElement.style.setProperty('--view-y', `${Math.round(window.innerHeight / 2)}px`);
    mainRef.current.focus({ preventScroll: true });
  }, [pathname, navigationType]);

  return (
    <div className="stage">
      <div className="app">
        <header className="app-header">
          <Link to="/dashboard" className="brand" {...pointerTilt}>
            <Coin />
            <span className="brand__name">Dime Detective</span>
          </Link>
          <nav className="app-nav" aria-label="Main">
            {LINKS.map(({ to, label, icon }, i) => {
              const iconOnly = to === '/settings';
              return (
                <NavLink
                  key={to}
                  to={to}
                  className={({ isActive }) => `tab${iconOnly ? ' tab--icon' : ''}${isActive ? ' active' : ''}`}
                  aria-label={iconOnly ? label : undefined}
                  title={iconOnly ? label : undefined}
                  style={{ '--i': i }}
                >
                  <NavIcon name={icon} />
                  {!iconOnly && <span>{label}</span>}
                </NavLink>
              );
            })}
          </nav>
          <button type="button" className="menu-button" aria-haspopup="dialog" aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}>
            <span className="menu-button__bars" aria-hidden="true" />
            Menu
          </button>
        </header>

        <main className="app-main" ref={mainRef} tabIndex={-1}>
          <Outlet />
        </main>

        <footer className="app-footer">
          API status: {health} · <Link to="/privacy">Privacy</Link>
        </footer>
      </div>
      <MainMenu open={menuOpen} onClose={closeMenu} links={LINKS} userName={user.name} onLogout={handleLogout} />
    </div>
  );
}
