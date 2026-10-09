import { describe, it, expect, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ThemePicker from './ThemePicker.jsx';
import { DEFAULT_THEME, THEMES } from '../lib/themes.js';

afterEach(() => {
  localStorage.clear();
  delete document.documentElement.dataset.theme;
});

describe('ThemePicker', () => {
  it('starts on the default theme', () => {
    render(<ThemePicker />);
    expect(document.documentElement.dataset.theme).toBe(DEFAULT_THEME);
  });

  it('lists every theme with a preview swatch', async () => {
    render(<ThemePicker />);
    await userEvent.click(screen.getByRole('button', { name: /Theme/ }));
    for (const theme of THEMES) {
      expect(screen.getByRole('button', { name: theme.label })).toBeInTheDocument();
    }
  });

  it('applies and remembers the chosen theme', async () => {
    render(<ThemePicker />);
    await userEvent.click(screen.getByRole('button', { name: /Theme/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Dracula' }));

    expect(document.documentElement.dataset.theme).toBe('dracula');
    expect(document.documentElement.style.colorScheme).toBe('dark');
    expect(localStorage.getItem('dime-detective:theme')).toBe('dracula');
    expect(screen.queryByRole('button', { name: 'Dracula' })).not.toBeInTheDocument(); // menu closed
  });

  it('restores a saved theme on the next visit', () => {
    localStorage.setItem('dime-detective:theme', 'monokai');
    render(<ThemePicker />);
    expect(document.documentElement.dataset.theme).toBe('monokai');
  });

  it('ignores an unknown saved value', () => {
    localStorage.setItem('dime-detective:theme', 'not-a-theme');
    render(<ThemePicker />);
    expect(document.documentElement.dataset.theme).toBe(DEFAULT_THEME);
  });
});
