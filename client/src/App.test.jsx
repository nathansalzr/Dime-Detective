import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation, useNavigate } from 'react-router';
import App from './App.jsx';

const dana = { id: 'u1', name: 'Dana', email: 'dana@example.com' };
const json = (status, body) => ({ ok: status < 400, status, json: async () => body });

const badLink = json(400, { error: 'This link has expired or was already used. Ask for a new one.' });

// A tiny fake API that remembers whether someone is logged in, so tests never need
// a running server. `loggedIn` sets the starting state (like a saved cookie).
function fakeServer({ loggedIn = false, transactionsStatus = 200, siteKey = null } = {}) {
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
        if (body.email === 'unverified@example.com') return json(403, { error: 'Verify your email first. Check your inbox for a link.' });
        return json(401, { error: 'Invalid email or password' });
      case '/api/auth/signup/start':
        if (body.email === 'busy@example.com') return json(429, { error: 'Too many attempts. Try again in 1 minute.' });
        return json(202, { message: 'Check your email' });
      case '/api/auth/signup/finish':
        if (body.token !== 'good-token') return badLink;
        user = { id: 'u2', name: body.name, email: 'sam@example.com', onboarding: 'look' };
        return json(201, { user });
      case '/api/bot-check':
        return json(200, { siteKey });
      case '/api/contact':
        return json(200, { email: 'help@example.com' });
      case '/api/auth/password/forgot':
        return json(202, { message: 'Check your email' });
      case '/api/auth/password/reset':
      case '/api/auth/verify':
        return body.token === 'good-token' ? { ok: true, status: 204, json: async () => null } : badLink;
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

// Shows the address bar, so a test can check it.
function Address() {
  const { pathname, hash } = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <output data-testid="address">{pathname + hash}</output>
      <button onClick={() => navigate(`${pathname}#second-token`)}>open another link</button>
    </>
  );
}

function renderAt(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
      <Address />
    </MemoryRouter>,
  );
}

const sentTo = (fetchMock, url) => fetchMock.mock.calls.filter(([u]) => u === url).map(([, options]) => JSON.parse(options.body));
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
  async function askForLink({ email = 'sam@example.com' } = {}) {
    const user = userEvent.setup();
    if (email) await user.type(await screen.findByLabelText('Email'), email);
    await user.click(screen.getByRole('button', { name: 'Send me a link' }));
    return user;
  }

  it('asks for an email first, and says to check it', async () => {
    const fetchMock = fakeServer();
    renderAt('/signup');
    await askForLink();

    expect(await screen.findByRole('heading', { name: 'Check your email' })).toHaveFocus();
    expect(screen.getByText(/sam@example\.com/)).toBeInTheDocument();
    expect(sentTo(fetchMock, '/api/auth/signup/start')).toEqual([{ email: 'sam@example.com' }]);
  });

  it('can send the link again', async () => {
    const fetchMock = fakeServer();
    renderAt('/signup');
    const user = await askForLink();
    await user.click(await screen.findByRole('button', { name: 'Send it again' }));

    expect(await screen.findByText('Sent again.')).toBeInTheDocument();
    expect(sentTo(fetchMock, '/api/auth/signup/start')).toHaveLength(2);
  });

  it('can go back to fix a mistyped address', async () => {
    renderAt('/signup');
    const user = await askForLink();
    await user.click(await screen.findByRole('button', { name: 'Use a different address' }));
    expect(screen.getByLabelText('Email')).toHaveValue('sam@example.com');
  });

  it("shows the server's message when it has to wait", async () => {
    renderAt('/signup');
    await askForLink({ email: 'busy@example.com' });
    expect(await screen.findByRole('alert')).toHaveTextContent('Too many attempts. Try again in 1 minute.');
  });

  it('refuses something that is not an email without calling the API', async () => {
    const fetchMock = fakeServer();
    renderAt('/signup');
    await askForLink({ email: 'sam' });
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a valid email address.');
    expect(calledWith(fetchMock, '/api/auth/signup/start')).toBe(false);
  });

  it('links between login and sign-up', async () => {
    renderAt('/login');
    await userEvent.click(await screen.findByRole('link', { name: 'Create an account' }));
    expect(screen.getByRole('button', { name: 'Send me a link' })).toBeInTheDocument();
  });
});

describe('the link from a sign-up email', () => {
  async function fillIn({ name = 'Sam', password = 'long enough to pass' } = {}) {
    const user = userEvent.setup();
    if (name) await user.type(await screen.findByLabelText('Name'), name);
    if (password) await user.type(screen.getByLabelText('Password'), password);
    await user.click(screen.getByRole('button', { name: 'Create account' }));
  }

  it('leads to a name and password, then the setup', async () => {
    const fetchMock = fakeServer();
    renderAt('/finish-signup#good-token');
    await fillIn();

    expect(await screen.findByRole('heading', { name: 'Welcome, Sam' })).toBeInTheDocument();
    expect(screen.getByTestId('address')).toHaveTextContent(/^\/welcome$/);
    expect(sentTo(fetchMock, '/api/auth/signup/finish')).toEqual([{ token: 'good-token', name: 'Sam', password: 'long enough to pass' }]);
  });

  it('disappears from the address bar, and is not used until the button is pressed', async () => {
    const fetchMock = fakeServer();
    renderAt('/finish-signup#good-token');
    await screen.findByLabelText('Name');
    expect(screen.getByTestId('address')).toHaveTextContent(/^\/finish-signup$/);
    expect(calledWith(fetchMock, '/api/auth/signup/finish')).toBe(false);
  });

  it.each([
    ['a short password', { password: 'short' }, 'Password must be 15 to 72 characters.'],
    ['no name', { name: '' }, 'Enter your name.'],
  ])('stops %s without calling the API', async (_what, form, message) => {
    const fetchMock = fakeServer();
    renderAt('/finish-signup#good-token');
    await screen.findByLabelText('Name');
    await fillIn(form);
    expect(screen.getByRole('alert')).toHaveTextContent(message);
    expect(calledWith(fetchMock, '/api/auth/signup/finish')).toBe(false);
  });

  it('warns someone who is logged in, and carries on after logging out', async () => {
    fakeServer({ loggedIn: true });
    renderAt('/finish-signup#good-token');
    expect(await screen.findByText(/logged in as Dana/)).toBeInTheDocument();
    expect(screen.queryByLabelText('Password')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Log out and continue' }));
    await fillIn();
    expect(await screen.findByRole('heading', { name: 'Welcome, Sam' })).toBeInTheDocument();
  });

  it('says so when it no longer works', async () => {
    renderAt('/finish-signup#old-token');
    await fillIn();
    expect(await screen.findByRole('alert')).toHaveTextContent('This link has expired or was already used.');
    expect(screen.getByRole('link', { name: 'Ask for a new link' })).toHaveAttribute('href', '/signup');
  });

  it('explains an address without a link in it', async () => {
    renderAt('/finish-signup');
    expect(await screen.findByText(/link is not complete/)).toBeInTheDocument();
    expect(screen.queryByLabelText('Name')).not.toBeInTheDocument();
  });
});

describe('the privacy page', () => {
  it.each([false, true])('opens whether or not someone is logged in (%s)', async (loggedIn) => {
    fakeServer({ loggedIn });
    renderAt('/privacy');
    expect(await screen.findByRole('heading', { name: 'Privacy', level: 1 })).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'help@example.com' })).toHaveAttribute('href', 'mailto:help@example.com');
    expect(screen.getByText(/about 8 days/)).toBeInTheDocument();
    expect(screen.getByText(/not encrypted by the app/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to the app' })).toHaveAttribute('href', '/');
  });

  it('starts at the top, with the keyboard there too', async () => {
    fakeServer({ loggedIn: true });
    renderAt('/dashboard');
    const link = await screen.findByRole('link', { name: 'Privacy' });
    document.documentElement.scrollTop = 500;
    await userEvent.click(link);
    expect(await screen.findByRole('heading', { name: 'Privacy', level: 1 })).toHaveFocus();
    expect(document.documentElement.scrollTop).toBe(0);
  });

  it.each(['/signup', '/finish-signup#good-token'])('is linked from %s', async (path) => {
    renderAt(path);
    expect(await screen.findByRole('link', { name: 'Privacy' })).toHaveAttribute('href', '/privacy');
  });

  it('is linked from every page of the app', async () => {
    fakeServer({ loggedIn: true });
    renderAt('/dashboard');
    expect(await screen.findByRole('link', { name: 'Privacy' })).toHaveAttribute('href', '/privacy');
  });
});

it('keeps the setup away from an account that is older than it', async () => {
  fakeServer({ loggedIn: true });
  renderAt('/welcome');
  expect(await screen.findByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
});

it('says goodbye after an account was deleted', async () => {
  renderAt('/account-deleted');
  expect(await screen.findByText(/Your account was deleted/)).toHaveFocus();
  expect(screen.getByRole('link', { name: 'Back to login' })).toHaveAttribute('href', '/login');
});

it('never tells someone who is logged in that their account was deleted', async () => {
  fakeServer({ loggedIn: true });
  renderAt('/account-deleted');
  expect(await screen.findByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
});

describe('a forgotten password', () => {
  it('login leads to a page that sends a link, without saying whether there is an account', async () => {
    const fetchMock = fakeServer();
    renderAt('/login');
    await userEvent.click(await screen.findByRole('link', { name: 'Forgot your password?' }));
    await userEvent.type(screen.getByLabelText('Email'), 'dana@example.com');
    await userEvent.click(screen.getByRole('button', { name: 'Send me a link' }));

    expect(await screen.findByRole('heading', { name: 'Check your email' })).toHaveFocus();
    expect(screen.getByText(/If dana@example\.com has an account/)).toBeInTheDocument();
    expect(sentTo(fetchMock, '/api/auth/password/forgot')).toEqual([{ email: 'dana@example.com' }]);
  });

  async function choose(password, confirm = password) {
    await userEvent.type(await screen.findByLabelText('New password'), password);
    await userEvent.type(screen.getByLabelText('Confirm new password'), confirm);
    await userEvent.click(screen.getByRole('button', { name: 'Change password' }));
  }

  it('the link leads to a new password, then login', async () => {
    const fetchMock = fakeServer();
    renderAt('/reset-password#good-token');
    await choose('long enough to pass');

    expect(await screen.findByText(/Your password was changed/)).toHaveFocus();
    expect(screen.getByRole('link', { name: 'Log in' })).toHaveAttribute('href', '/login');
    expect(sentTo(fetchMock, '/api/auth/password/reset')).toEqual([{ token: 'good-token', password: 'long enough to pass' }]);
    expect(screen.getByTestId('address')).toHaveTextContent(/^\/reset-password$/);
  });

  it.each([
    ['short', 'short', 'Password must be 15 to 72 characters.'],
    ['long enough to pass', 'long enough to fail', 'The new passwords don’t match.'],
  ])('stops %s and %s without calling the API', async (password, confirm, message) => {
    const fetchMock = fakeServer();
    renderAt('/reset-password#good-token');
    await choose(password, confirm);
    expect(screen.getByRole('alert')).toHaveTextContent(message);
    expect(calledWith(fetchMock, '/api/auth/password/reset')).toBe(false);
  });

  it('shows no form until it knows whether someone is logged in', async () => {
    fakeServer({ loggedIn: true });
    renderAt('/reset-password#good-token');
    expect(screen.queryByLabelText('New password')).not.toBeInTheDocument();
    expect(await screen.findByText(/logged in as Dana/)).toBeInTheDocument();
  });

  it('an old link says so and leads to a new one', async () => {
    renderAt('/reset-password#old-token');
    await choose('long enough to pass');
    expect(await screen.findByRole('alert')).toHaveTextContent('This link has expired or was already used.');
    expect(screen.getByRole('link', { name: 'Ask for a new link' })).toHaveAttribute('href', '/forgot-password');
  });
});

describe('the link that verifies an older account', () => {
  it('is only used when the button is pressed, and then leads to login', async () => {
    const fetchMock = fakeServer();
    renderAt('/verify-email#good-token');
    const button = await screen.findByRole('button', { name: 'Verify my email' });
    expect(calledWith(fetchMock, '/api/auth/verify')).toBe(false);

    await userEvent.click(button);
    expect(await screen.findByText('Your email is verified.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Log in' })).toHaveAttribute('href', '/login');
    expect(sentTo(fetchMock, '/api/auth/verify')).toEqual([{ token: 'good-token' }]);
  });

  it('says so when it no longer works', async () => {
    renderAt('/verify-email#old-token');
    await userEvent.click(await screen.findByRole('button', { name: 'Verify my email' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('This link has expired or was already used.');
  });

  it('starts fresh when a second link is opened in the same tab', async () => {
    const fetchMock = fakeServer();
    renderAt('/verify-email#good-token');
    await userEvent.click(await screen.findByRole('button', { name: 'Verify my email' }));
    await screen.findByText('Your email is verified.');

    await userEvent.click(screen.getByRole('button', { name: 'open another link' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Verify my email' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(sentTo(fetchMock, '/api/auth/verify')).toEqual([{ token: 'good-token' }, { token: 'second-token' }]);
  });

  it('login passes on the message that a link was sent', async () => {
    renderAt('/login');
    await fillLogin('unverified@example.com', 'correct horse battery');
    expect(await screen.findByRole('alert')).toHaveTextContent('Verify your email first. Check your inbox for a link.');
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
