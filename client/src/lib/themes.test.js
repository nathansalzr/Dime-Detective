import { describe, it, expect, afterEach } from 'vitest';
import { DEFAULT_THEME, applyTheme, loadTheme, saveTheme } from './themes.js';

// The browser copy of the theme (used before login and on the login page). The account
// copy is tested in SettingsPage.test.jsx (US-10).
afterEach(() => {
  localStorage.clear();
  delete document.documentElement.dataset.theme;
});

describe('themes', () => {
  it('starts on the default theme', () => {
    expect(loadTheme()).toBe(DEFAULT_THEME);
  });

  it('remembers a saved theme for the next visit', () => {
    saveTheme('monokai');
    expect(loadTheme()).toBe('monokai');
  });

  it('ignores an unknown saved value', () => {
    localStorage.setItem('dime-detective:theme', 'not-a-theme');
    expect(loadTheme()).toBe(DEFAULT_THEME);
  });

  it('applies a theme to the page, with the right light/dark color scheme', () => {
    applyTheme('dracula');
    expect(document.documentElement.dataset.theme).toBe('dracula');
    expect(document.documentElement.style.colorScheme).toBe('dark');
  });
});
