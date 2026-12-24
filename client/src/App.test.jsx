import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import App from './App.jsx';

const dana = { id: 'u1', name: 'Dana', email: 'dana@example.com' };
const json = (status, body) => ({ ok: status < 400, status, json: async () => body });

// A tiny fake API that remembers whether someone is logged in, so tests never need
// a running server. `loggedIn` sets the starting state (like a saved cookie).
function fakeServer({ loggedIn = false, transactionsStatus = 200 } = {}) {
  let user = loggedIn ? dana : null;
  const fetchMock = vi.fn(async (url, options = {}) => {
    const body = options.body ? JSON.parse(options.body) : {};
    if (String(url).startsWith('/api/budgets')) return json(200, { period: '2026-11', budgets: [] });
    if (String(url).startsWith('/api/bills')) return json(200, { overdue: [], upcoming: [] });
    if (String(url).startsWith('/api/reports/summary')) {
      return json(200, { month: '2026-11', incomeCents: 0, expenseCents: 0, savedToGoalsCents: 0, netCents: 0, byCategory: [] });
    }
    if (String(url).startsWith('/api/reports/trend')) return json(200, { months: [] });
    if (String(url).startsWith('/api/insights')) return json(200, { month: '2026-11', clues: [] });
    switch (url) {
      case '/api/auth/me':
        return user ? json(200, { user }) : json(401, { error: 'Not logged in' });
      case '/api/auth/login':
        if (body.email === dana.email && body.password === 'correct horse battery') {
          user = dana;
          return json(200, { user });
        }
        return json(401, { error: 'Invalid email or password' });
      case '/api/auth/signup':
        if (body.email === 'taken@example.com') return json(409, { error: 'An account with this email already exists' });
        user = { id: 'u2', name: body.name, email: body.email };
        return json(201, { user });
      case '/api/auth/logout':
        user = null;
        return { ok: true, status: 204, json: async () => null };
      case '/api/transactions':
        if (!user || transactionsStatus === 401) return json(401, { error: 'Not logged in' });
        return json(200, { transactions: [] });
      default:
        return json(200, { status: 'ok' });
    }
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function renderAt(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

const calledWith = (fetchMock, url) => fetchMock.mock.calls.some(([u]) => u === url);

async function fillLogin(email, password) {
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText('Email'), email);
  await user.type(screen.getByLabelText('Password'), password);
  await user.click(screen.getByRole('button', { name: 'Log in' }));
}

beforeEach(() => fakeServer());
afterEach(() => vi.unstubAllGlobals());

describe('when logged out (US-3 AC4)', () => {
  it.each(['/', '/dashboard', '/transactions', '/nowhere'])('sends %s to the login page', async (path) => {
    renderAt(path);
    expect(await screen.findByRole('button', { name: 'Log in' })).toBeInTheDocument();
  });
});

describe('logging in (US-3 AC2)', () => {
  it('goes to the dashboard with the right email and password', async () => {
    renderAt('/login');
    await fillLogin('dana@example.com', 'correct horse battery');

    expect(await screen.findByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
    expect(screen.getByText('Signed in as Dana')).toBeInTheDocument();
  });

  it('shows an error for a wrong password and stays on login', async () => {
    renderAt('/login');
    await fillLogin('dana@example.com', 'wrong password');

    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid email or password');
    expect(screen.getByRole('button', { name: 'Log in' })).toBeInTheDocument();
  });

  it('asks for both fields before calling the API', async () => {
    const fetchMock = fakeServer();
    renderAt('/login');
    await userEvent.click(await screen.findByRole('button', { name: 'Log in' }));

    expect(screen.getByRole('alert')).toHaveTextContent('Enter your email and password.');
    expect(calledWith(fetchMock, '/api/auth/login')).toBe(false);
  });

  it('returns to the page the user first asked for', async () => {
    renderAt('/transactions');
    await fillLogin('dana@example.com', 'correct horse battery');

    expect(await screen.findByRole('heading', { name: 'Transactions', level: 1 })).toBeInTheDocument();
  });
});

describe('signing up (US-3 AC1)', () => {
  async function fillSignup({ name = 'Sam', email = 'sam@example.com', password = 'long enough to pass' } = {}) {
    const user = userEvent.setup();
    if (name) await user.type(await screen.findByLabelText('Name'), name);
    if (email) await user.type(screen.getByLabelText('Email'), email);
    if (password) await user.type(screen.getByLabelText('Password'), password);
    await user.click(screen.getByRole('button', { name: 'Create account' }));
  }

  it('creates the account and lands on the dashboard', async () => {
    renderAt('/signup');
    await fillSignup();

    expect(await screen.findByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
    expect(screen.getByText('Signed in as Sam')).toBeInTheDocument();
  });

  it('shows the server message when the email is taken', async () => {
    renderAt('/signup');
    await fillSignup({ email: 'taken@example.com' });

    expect(await screen.findByRole('alert')).toHaveTextContent('An account with this email already exists');
  });

  it('rejects a short password without calling the API', async () => {
    const fetchMock = fakeServer();
    renderAt('/signup');
    await fillSignup({ password: 'short' });

    expect(screen.getByRole('alert')).toHaveTextContent('Password must be 15 to 72 characters.');
    expect(calledWith(fetchMock, '/api/auth/signup')).toBe(false);
  });

  it('links between login and sign-up', async () => {
    renderAt('/login');
    await userEvent.click(await screen.findByRole('link', { name: 'Create an account' }));
    expect(screen.getByRole('button', { name: 'Create account' })).toBeInTheDocument();
  });
});

describe('when logged in', () => {
  beforeEach(() => fakeServer({ loggedIn: true }));

  it('stays logged in after a refresh (session restored from /auth/me)', async () => {
    renderAt('/dashboard');
    expect(await screen.findByText('Signed in as Dana')).toBeInTheDocument();
  });

  it('skips the login page', async () => {
    renderAt('/login');
    expect(await screen.findByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
  });

  it('logs out and returns to the login page (US-3 AC3)', async () => {
    const fetchMock = fakeServer({ loggedIn: true });
    renderAt('/transactions');
    await userEvent.click(await screen.findByRole('button', { name: 'Menu' }));
    await userEvent.click(screen.getByRole('button', { name: 'Log out' }));

    expect(await screen.findByRole('button', { name: 'Log in' })).toBeInTheDocument();
    expect(calledWith(fetchMock, '/api/auth/logout')).toBe(true);
  });

  it('returns to login if the session ends mid-visit (US-3 AC4)', async () => {
    fakeServer({ loggedIn: true, transactionsStatus: 401 });
    renderAt('/transactions');

    expect(await screen.findByRole('button', { name: 'Log in' })).toBeInTheDocument();
  });

  it('opens Transactions from its dashboard tile', async () => {
    renderAt('/dashboard');
    await userEvent.click(await screen.findByRole('link', { name: /Transactions.*Record income/ }));
    expect(screen.getByRole('heading', { name: 'Transactions', level: 1 })).toBeInTheDocument();
  });

  it('opens Budgets from its dashboard tile (US-5)', async () => {
    renderAt('/dashboard');
    await userEvent.click(await screen.findByRole('link', { name: /Budgets.*Set monthly limits/ }));
    expect(await screen.findByRole('heading', { name: 'Budgets', level: 1 })).toBeInTheDocument();
  });

  it('opens Bills from its dashboard tile (US-7)', async () => {
    renderAt('/dashboard');
    await userEvent.click(await screen.findByRole('link', { name: /Bills.*recurring bills/ }));
    expect(await screen.findByRole('heading', { name: 'Bills', level: 1 })).toBeInTheDocument();
  });

  it('shows every feature as built: no "coming soon" tiles left, Case Files is on the dashboard', async () => {
    renderAt('/dashboard');
    await screen.findByRole('heading', { name: 'Dashboard' });
    // Reports & Charts is the dashboard itself (US-8) and Case Files is its panel (US-9)
    expect(screen.queryAllByText(/^Coming in Sprint/)).toHaveLength(0);
    expect(screen.getByRole('heading', { name: /Case Files/ })).toBeInTheDocument();
  });

  it('the header has a named tab for every page, marks the current one, and leaves the account to the menu', async () => {
    renderAt('/transactions');
    const header = await screen.findByRole('banner');
    const tabs = within(within(header).getByRole('navigation', { name: 'Main' })).getAllByRole('link');
    const current = () => tabs.filter((tab) => tab.getAttribute('aria-current') === 'page');

    tabs.forEach((tab, i) => expect(tab).toHaveAccessibleName(['Dashboard', 'Transactions', 'Budgets', 'Savings Goals', 'Bills', 'Settings'][i]));
    expect(tabs).toHaveLength(6);
    expect(current()).toEqual([tabs[1]]);
    expect(within(header).getByRole('link', { name: 'Dime Detective' })).toHaveAttribute('href', '/dashboard');
    expect(within(header).getAllByRole('button').map((button) => button.textContent)).toEqual(['Menu']);

    await userEvent.click(tabs[5]);
    expect(await screen.findByRole('heading', { name: 'Settings', level: 1 })).toBeInTheDocument();
    expect(current()).toEqual([tabs[5]]);
  });

  describe('the menu', () => {
    const openMenu = async () => {
      const button = await screen.findByRole('button', { name: 'Menu' });
      await userEvent.click(button);
      return { button, menu: screen.getByRole('dialog', { name: 'Menu' }) };
    };

    it('opens with every page, the motion setting and Log out, and closes back to its button', async () => {
      renderAt('/transactions');
      const { button, menu } = await openMenu();

      expect(button).toHaveAttribute('aria-expanded', 'true');
      expect(document.documentElement.dataset.menu).toBe('open');
      expect(within(menu).getAllByRole('link').map((link) => link.textContent)).toEqual([
        'Dashboard',
        'Transactions',
        'Budgets',
        'Savings Goals',
        'Bills',
        'Settings',
      ]);
      expect(within(menu).getByRole('link', { name: 'Transactions' })).toHaveAttribute('aria-current', 'page');
      expect(within(menu).getByRole('group', { name: 'Motion and 3D effects' })).toBeInTheDocument();
      expect(within(menu).getByRole('button', { name: 'Log out' })).toBeInTheDocument();

      await userEvent.click(within(menu).getByRole('button', { name: 'Close' }));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(document.documentElement.dataset.menu).toBeUndefined();
      expect(button).toHaveAttribute('aria-expanded', 'false');
      expect(button).toHaveFocus();
    });

    it('closes when the browser closes it (Escape), and can be opened again', async () => {
      renderAt('/transactions');
      const { menu } = await openMenu();
      act(() => menu.close());
      expect(document.documentElement.dataset.menu).toBeUndefined();
      await openMenu();
    });

    it('a link opens its page, closes the menu and moves the keyboard to the page', async () => {
      renderAt('/transactions');
      const { menu } = await openMenu();
      await userEvent.click(within(menu).getByRole('link', { name: 'Budgets' }));

      expect(await screen.findByRole('heading', { name: 'Budgets', level: 1 })).toBeInTheDocument();
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(screen.getByRole('main')).toHaveFocus();
    });

    it('logging out from it leaves nothing open behind the login page', async () => {
      renderAt('/transactions');
      const { menu } = await openMenu();
      await userEvent.click(within(menu).getByRole('button', { name: 'Log out' }));

      expect(await screen.findByRole('button', { name: 'Log in' })).toBeInTheDocument();
      expect(document.documentElement.dataset.menu).toBeUndefined();
    });
  });

  it('shows the API status in the layout footer', async () => {
    renderAt('/transactions');
    expect(await screen.findByText(/API status: ok/)).toBeInTheDocument();
  });
});
