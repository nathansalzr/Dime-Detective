// Color themes the user can pick in Settings. The colors live in
// src/styles/themes.css; each id here must match a [data-theme='…'] block there, and
// the id list in server/src/models/User.js (a server test checks).
// The choice is saved in this browser (before login and on the login page) and, once
// picked in Settings, on the account too (US-10), so it follows the user to any browser.

export const THEMES = [
  { id: 'detective', label: 'Detective', mode: 'light' },
  { id: 'light-modern', label: 'Light Modern', mode: 'light' },
  { id: 'dark-modern', label: 'Dark Modern', mode: 'dark' },
  { id: 'monokai', label: 'Monokai', mode: 'dark' },
  { id: 'solarized-light', label: 'Solarized Light', mode: 'light' },
  { id: 'dracula', label: 'Dracula', mode: 'dark' },
];

export const DEFAULT_THEME = 'detective';
const STORAGE_KEY = 'dime-detective:theme';

export function getTheme(id) {
  return THEMES.find((t) => t.id === id) ?? THEMES.find((t) => t.id === DEFAULT_THEME);
}

// Storage can be unavailable (private windows, blocked site data), so every
// read and write is wrapped and falls back to the default theme.
export function loadTheme() {
  try {
    return getTheme(localStorage.getItem(STORAGE_KEY)).id;
  } catch {
    return DEFAULT_THEME;
  }
}

export function saveTheme(id) {
  try {
    localStorage.setItem(STORAGE_KEY, id);
  } catch {
    // Not saved; the theme still applies for this visit.
  }
}

// Puts the theme on <html> so every page, including login, picks it up.
// color-scheme makes native controls (inputs, scrollbars) match light/dark.
export function applyTheme(id) {
  const theme = getTheme(id);
  document.documentElement.dataset.theme = theme.id;
  document.documentElement.style.colorScheme = theme.mode;
}
