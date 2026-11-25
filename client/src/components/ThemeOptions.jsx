import { THEMES } from '../lib/themes.js';

// The theme choices on the Settings page. Each option previews its colors by putting
// data-theme on its own swatch, so you see a theme before picking it. aria-pressed
// tells screen readers which one is on.
export default function ThemeOptions({ value, onChoose, disabled = false }) {
  return (
    <div className="theme-grid" role="group" aria-label="Theme">
      {THEMES.map((theme) => (
        <button
          key={theme.id}
          type="button"
          className="theme-option"
          aria-pressed={theme.id === value}
          onClick={() => onChoose(theme.id)}
          disabled={disabled}
        >
          <span className="theme-swatch" data-theme={theme.id} aria-hidden="true">
            <span className="theme-swatch__bar" />
            <span className="theme-swatch__dot theme-swatch__dot--income" />
            <span className="theme-swatch__dot theme-swatch__dot--expense" />
          </span>
          <span className="theme-option__label">{theme.label}</span>
          {theme.id === value && (
            <span className="theme-option__check" aria-hidden="true">
              ✓
            </span>
          )}
        </button>
      ))}
    </div>
  );
}
