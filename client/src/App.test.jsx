import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import App from './App.jsx';

function renderAt(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  // Fake the network so tests never need a running server.
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url) => ({
      ok: true,
      json: async () => (url === '/api/transactions' ? { transactions: [] } : { status: 'ok' }),
    })),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('App routing', () => {
  it('sends / to the login page', () => {
    renderAt('/');
    expect(screen.getByRole('button', { name: 'Log in' })).toBeInTheDocument();
  });

  it('logs in to the dashboard (UI-only login)', async () => {
    renderAt('/login');
    await userEvent.click(screen.getByRole('button', { name: 'Log in' }));
    expect(screen.getByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
  });

  it('opens Transactions from its dashboard tile', async () => {
    renderAt('/dashboard');
    await userEvent.click(screen.getByRole('link', { name: /Transactions.*Record income/ }));
    expect(screen.getByRole('heading', { name: 'Transactions', level: 1 })).toBeInTheDocument();
  });

  it('shows unbuilt features as coming soon, not as links', () => {
    renderAt('/dashboard');
    expect(screen.queryByRole('link', { name: /Budgets/ })).not.toBeInTheDocument();
    expect(screen.getAllByText(/^Coming in Sprint/)).toHaveLength(6);
  });

  it('shows the API status in the layout footer', async () => {
    renderAt('/transactions');
    expect(await screen.findByText(/API status: ok/)).toBeInTheDocument();
  });

  it('returns to login from Log out', async () => {
    renderAt('/transactions');
    await userEvent.click(screen.getByRole('link', { name: 'Log out' }));
    expect(screen.getByRole('button', { name: 'Log in' })).toBeInTheDocument();
  });
});
