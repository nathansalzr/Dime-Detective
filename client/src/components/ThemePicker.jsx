import { useEffect, useRef, useState } from 'react';
import { THEMES, applyTheme, loadTheme, saveTheme } from '../lib/themes.js';

// Header button that opens a list of themes. Each option previews its colors
// by putting data-theme on its own swatch, so you see a theme before picking it.
export default function ThemePicker() {
  const [themeId, setThemeId] = useState(loadTheme);
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);

  useEffect(() => {
    applyTheme(themeId);
    saveTheme(themeId);
  }, [themeId]);

  // Close on outside click or Escape.
  useEffect(() => {
    if (!open) return undefined;
    function onPointerDown(event) {
      if (!rootRef.current?.contains(event.target)) setOpen(false);
    }
    function onKeyDown(event) {
      if (event.key === 'Escape') setOpen(false);
    }
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  function choose(id) {
    setThemeId(id);
    setOpen(false);
  }

  return (
    <div className="theme-picker" ref={rootRef}>
      <button
        type="button"
        className="btn btn--ghost"
        aria-haspopup="true"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <span aria-hidden="true">🎨</span> Theme
      </button>

      {open && (
        <div className="theme-menu card" role="group" aria-label="Choose a theme">
          {THEMES.map((theme) => (
            <button
              key={theme.id}
              type="button"
              className="theme-option"
              aria-pressed={theme.id === themeId}
              onClick={() => choose(theme.id)}
            >
              <span className="theme-swatch" data-theme={theme.id} aria-hidden="true">
                <span className="theme-swatch__bar" />
                <span className="theme-swatch__dot theme-swatch__dot--income" />
                <span className="theme-swatch__dot theme-swatch__dot--expense" />
              </span>
              <span className="theme-option__label">{theme.label}</span>
              {theme.id === themeId && (
                <span className="theme-option__check" aria-hidden="true">
                  ✓
                </span>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
