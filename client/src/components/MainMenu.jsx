import { useEffect, useRef } from 'react';
import { NavLink } from 'react-router';
import MotionOptions from './MotionOptions.jsx';

// The full menu. A native modal <dialog> brings what a menu needs from the browser: focus
// stays inside, Escape closes it, the page behind can't be reached, and closing returns
// focus to the button. While it is open the page behind tilts back (styles/depth.css).
export default function MainMenu({ open, onClose, links, userName, onTour, onLogout }) {
  const dialogRef = useRef(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!open) return undefined;
    const root = document.documentElement;
    // the page tilts around the part of it that is on screen
    root.style.setProperty('--view-y', `${Math.round(window.scrollY + window.innerHeight / 2)}px`);
    root.dataset.menu = 'open';
    dialog.showModal();
    return () => {
      delete root.dataset.menu;
      dialog.close();
    };
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      id="main-menu"
      className="menu"
      aria-label="Menu"
      onClose={onClose}
      onClick={(event) => event.target === event.currentTarget && onClose()}
    >
      <div className="menu__panel">
        <button type="button" className="menu-button menu-button--close" onClick={onClose}>
          <span className="menu-button__bars" aria-hidden="true" />
          Close
        </button>
        <nav className="menu__links" aria-label="All pages">
          {links.map(({ to, label }, i) => (
            <NavLink key={to} to={to} onClick={onClose} style={{ '--i': i }}>
              {label}
            </NavLink>
          ))}
        </nav>
        <MotionOptions />
        <div>
          <button type="button" className="btn btn--ghost" onClick={onTour}>
            Take the tour
          </button>
        </div>
        <div className="menu__account">
          <span>Signed in as {userName}</span>
          <button type="button" className="btn btn--ghost" onClick={onLogout}>
            Log out
          </button>
        </div>
      </div>
    </dialog>
  );
}
