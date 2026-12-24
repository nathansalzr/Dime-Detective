import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import ProtectedRoute from '../components/ProtectedRoute.jsx';
import { AuthProvider } from '../context/AuthContext.jsx';
import SettingsPage from './SettingsPage.jsx';

const dana = { id: 'u1', name: 'Dana', email: 'dana@example.com', theme: null };
const json = (status, body) => ({ ok: status < 400, status, json: async () => body });

// Fake API for the settings routes. `failTheme` makes saving a theme fail;
// `passwordError` makes the password change answer 400 with that message.
function fakeApi({ user = dana, failTheme = false, passwordError, expired = false, holdTheme = false, deleteError } = {}) {
  let current = { ...user };
  const fetchMock = vi.fn(async (url, options = {}) => {
    const body = options.body ? JSON.parse(options.body) : {};
    if (url === '/api/auth/me' && (options.method ?? 'GET') === 'GET') return json(200, { user: current });
    if (expired && options.method && options.method !== 'GET') return json(401, { error: 'Not logged in' });
    if (url === '/api/auth/me' && options.method === 'PATCH') {
      if (failTheme && body.theme) return json(500, { error: 'Internal server error' });
      if (holdTheme && body.theme) return new Promise(() => {}); // the save never answers
      current = { ...current, ...body };
      return json(200, { user: current });
    }
    if (url === '/api/auth/me' && options.method === 'DELETE') return deleteError ? json(deleteError === 'crash' ? 500 : 400, { error: deleteError }) : { ok: true, status: 204, json: async () => null };
    if (url === '/api/auth/me/password') return passwordError ? json(400, { error: passwordError }) : { ok: true, status: 204, json: async () => null };
    if (url === '/api/auth/logout') return { ok: true, status: 204, json: async () => null };
    return json(404, { error: 'not found' });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const calls = (fetchMock, url, method) => fetchMock.mock.calls.filter(([u, o]) => u === url && (o?.method ?? 'GET') === method);

async function renderPage() {
  render(
    <MemoryRouter initialEntries={['/settings']}>
      <AuthProvider>
        <Routes>
          {/* the same guard the app uses: the page only renders once we know who's logged in */}
          <Route element={<ProtectedRoute />}>
            <Route path="/settings" element={<SettingsPage />} />
          </Route>
          <Route path="/welcome" element={<h1>Setup</h1>} />
          <Route path="/login" element={<h1>Log in</h1>} />
          <Route path="/account-deleted" element={<h1>Account deleted</h1>} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );
  await screen.findByRole('heading', { name: 'Settings', level: 1 });
}

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
  delete document.documentElement.dataset.theme;
});

describe('SettingsPage (US-10)', () => {
  it('has Profile, Appearance, Security and Session sections; the email is shown but not editable', async () => {
    fakeApi();
    await renderPage();

    for (const name of ['Profile', 'Appearance', 'Security', 'Session']) {
      expect(screen.getByRole('region', { name })).toBeInTheDocument();
    }
    expect(screen.getByLabelText('Name')).toHaveValue('Dana');
    expect(screen.getByLabelText('Email')).toHaveValue('dana@example.com');
    expect(screen.getByLabelText('Email')).toHaveAttribute('readonly');
  });

  describe('Delete account', () => {
    const section = () => within(screen.getByRole('region', { name: 'Delete account' }));

    async function remove(password) {
      if (password) await userEvent.type(section().getByLabelText('Your password'), password);
      await userEvent.click(section().getByRole('button', { name: 'Delete my account' }));
    }

    it('asks for the password, deletes, and says so', async () => {
      const fetchMock = fakeApi();
      await renderPage();
      expect(section().getByText(/can’t be undone/)).toBeInTheDocument();
      await remove('correct horse battery');

      expect(await screen.findByRole('heading', { name: 'Account deleted' })).toBeInTheDocument();
      const [[, options]] = calls(fetchMock, '/api/auth/me', 'DELETE');
      expect(JSON.parse(options.body)).toEqual({ password: 'correct horse battery', userId: 'u1' });
    });

    it('sends nothing without a password', async () => {
      const fetchMock = fakeApi();
      await renderPage();
      await remove('');
      expect(section().getByRole('alert')).toHaveTextContent('Enter your password.');
      expect(calls(fetchMock, '/api/auth/me', 'DELETE')).toEqual([]);
    });

    it('says what to do after a failure on the server', async () => {
      fakeApi({ deleteError: 'crash' });
      await renderPage();
      await remove('correct horse battery');
      expect(await section().findByRole('alert')).toHaveTextContent('Something went wrong. Log in again and check whether your account is still there.');
    });

    it('stays on the page after a wrong password, with the field cleared', async () => {
      fakeApi({ deleteError: 'Password is incorrect' });
      await renderPage();
      await remove('not my password');
      expect(await section().findByRole('alert')).toHaveTextContent('Password is incorrect');
      expect(section().getByLabelText('Your password')).toHaveValue('');
    });
  });

  describe('Profile', () => {
    it('saves a new name', async () => {
      const user = userEvent.setup();
      const fetchMock = fakeApi();
      await renderPage();

      await user.clear(screen.getByLabelText('Name'));
      await user.type(screen.getByLabelText('Name'), 'Dana Scully');
      await user.click(screen.getByRole('button', { name: 'Save name' }));

      expect(await screen.findByText('Name saved.')).toBeInTheDocument();
      expect(JSON.parse(calls(fetchMock, '/api/auth/me', 'PATCH')[0][1].body)).toEqual({ name: 'Dana Scully' });
    });

    it('a blank name shows an error and sends nothing', async () => {
      const user = userEvent.setup();
      const fetchMock = fakeApi();
      await renderPage();

      await user.clear(screen.getByLabelText('Name'));
      await user.click(screen.getByRole('button', { name: 'Save name' }));

      const profile = screen.getByRole('region', { name: 'Profile' });
      expect(within(profile).getByRole('alert')).toHaveTextContent('Name is required.');
      expect(calls(fetchMock, '/api/auth/me', 'PATCH')).toHaveLength(0);
    });
  });

  describe('Appearance', () => {
    it('US-10 AC1: picking a theme applies it now and saves it to the account', async () => {
      const user = userEvent.setup();
      const fetchMock = fakeApi();
      await renderPage();

      await user.click(screen.getByRole('button', { name: 'Dracula' }));

      expect(document.documentElement.dataset.theme).toBe('dracula');
      expect(localStorage.getItem('dime-detective:theme')).toBe('dracula');
      expect(screen.getByRole('button', { name: 'Dracula' })).toHaveAttribute('aria-pressed', 'true');
      expect(await screen.findByText('Theme saved to your account.')).toBeInTheDocument();
      expect(JSON.parse(calls(fetchMock, '/api/auth/me', 'PATCH')[0][1].body)).toEqual({ theme: 'dracula' });
    });

    it('if saving to the account fails, the theme goes back to the saved one everywhere and says so', async () => {
      const user = userEvent.setup();
      fakeApi({ user: { ...dana, theme: 'dracula' }, failTheme: true });
      await renderPage();

      await user.click(screen.getByRole('button', { name: 'Monokai' }));

      const appearance = screen.getByRole('region', { name: 'Appearance' });
      expect(await within(appearance).findByRole('alert')).toHaveTextContent("Couldn't save your theme, so it's back to Dracula.");
      expect(document.documentElement.dataset.theme).toBe('dracula');
      expect(localStorage.getItem('dime-detective:theme')).toBe('dracula'); // a reload shows Dracula too
      expect(screen.getByRole('button', { name: 'Dracula' })).toHaveAttribute('aria-pressed', 'true');
    });

    it('says when no theme is saved to the account yet, and stops saying it once one is', async () => {
      const user = userEvent.setup();
      fakeApi(); // theme: null
      await renderPage();
      expect(screen.getByText(/Not saved to your account yet/)).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Dracula' }));

      await screen.findByText('Theme saved to your account.');
      expect(screen.queryByText(/Not saved to your account yet/)).not.toBeInTheDocument();
    });

    it('the theme choices are disabled while a save is in progress, so a second click sends nothing', async () => {
      const user = userEvent.setup();
      const fetchMock = fakeApi({ holdTheme: true });
      await renderPage();

      await user.click(screen.getByRole('button', { name: 'Dracula' }));
      await user.click(screen.getByRole('button', { name: 'Monokai' }));

      expect(screen.getByRole('button', { name: 'Monokai' })).toBeDisabled();
      expect(calls(fetchMock, '/api/auth/me', 'PATCH')).toHaveLength(1);
    });

    it('US-10 AC2: a theme saved on the account is applied when the app loads', async () => {
      fakeApi({ user: { ...dana, theme: 'solarized-light' } });
      await renderPage();

      // applied by an effect, which can run just after the page appears
      await waitFor(() => expect(document.documentElement.dataset.theme).toBe('solarized-light'));
      expect(screen.getByRole('button', { name: 'Solarized Light' })).toHaveAttribute('aria-pressed', 'true');
    });
  });

  describe('Security: change password', () => {
    async function fill(user, { current = 'correct horse battery', next = 'battery staple correct', confirm = next } = {}) {
      if (current) await user.type(screen.getByLabelText('Current password'), current);
      if (next) await user.type(screen.getByLabelText('New password'), next);
      if (confirm) await user.type(screen.getByLabelText('Confirm new password'), confirm);
      await user.click(screen.getByRole('button', { name: 'Change password' }));
    }

    it('changes the password and clears the fields', async () => {
      const user = userEvent.setup();
      const fetchMock = fakeApi();
      await renderPage();

      await fill(user);

      expect(await screen.findByText('Password changed. Other browsers were logged out.')).toBeInTheDocument();
      expect(JSON.parse(calls(fetchMock, '/api/auth/me/password', 'POST')[0][1].body)).toEqual({
        currentPassword: 'correct horse battery',
        newPassword: 'battery staple correct',
      });
      expect(screen.getByLabelText('Current password')).toHaveValue('');
      expect(screen.getByLabelText('New password')).toHaveValue('');
    });

    it.each([
      ['passwords that do not match', { confirm: 'battery stapel' }, 'The new passwords don’t match.'],
      ['a too-short new password', { next: 'fourteen chars' }, 'New password must be 15 to 72 characters.'],
      ['no current password', { current: '' }, 'Enter your current password.'],
    ])('%s: shows an error and sends nothing', async (_name, values, message) => {
      const user = userEvent.setup();
      const fetchMock = fakeApi();
      await renderPage();

      await fill(user, values);

      const security = screen.getByRole('region', { name: 'Security' });
      expect(within(security).getByRole('alert')).toHaveTextContent(message);
      expect(calls(fetchMock, '/api/auth/me/password', 'POST')).toHaveLength(0);
    });

    it("shows the server's message for a wrong current password and stays logged in", async () => {
      const user = userEvent.setup();
      fakeApi({ passwordError: 'Current password is incorrect' });
      await renderPage();

      await fill(user, { current: 'wrong password' });

      expect(await screen.findByRole('alert')).toHaveTextContent('Current password is incorrect');
      expect(screen.getByRole('heading', { name: 'Settings', level: 1 })).toBeInTheDocument();
    });
  });

  describe('an expired session', () => {
    it.each([
      ['saving the name', async (user) => user.click(screen.getByRole('button', { name: 'Save name' }))],
      ['picking a theme', async (user) => user.click(screen.getByRole('button', { name: 'Monokai' }))],
    ])('%s sends the user to the login page', async (_name, act) => {
      const user = userEvent.setup();
      fakeApi({ expired: true });
      await renderPage();

      await act(user);

      expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument();
    });
  });

  describe('Setup and tour', () => {
    const section = () => within(screen.getByRole('region', { name: 'Setup and tour' }));

    it('says that nothing is removed, and starts the tour', async () => {
      const fetchMock = fakeApi();
      await renderPage();
      expect(section().getByText(/Nothing you already added is removed/)).toBeInTheDocument();

      await userEvent.click(section().getByRole('button', { name: 'Take the tour' }));
      expect(JSON.parse(calls(fetchMock, '/api/auth/me', 'PATCH')[0][1].body)).toEqual({ onboarding: 'tour' });
    });

    it('runs the setup again from its first step', async () => {
      const fetchMock = fakeApi();
      await renderPage();

      await userEvent.click(section().getByRole('button', { name: 'Run setup again' }));
      expect(await screen.findByRole('heading', { name: 'Setup' })).toBeInTheDocument();
      expect(JSON.parse(calls(fetchMock, '/api/auth/me', 'PATCH')[0][1].body)).toEqual({ onboarding: 'look' });
    });
  });

  describe('Session', () => {
    it('Log out ends the session and goes to the login page', async () => {
      const user = userEvent.setup();
      const fetchMock = fakeApi();
      await renderPage();

      await user.click(within(screen.getByRole('region', { name: 'Session' })).getByRole('button', { name: 'Log out' }));

      expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument();
      expect(calls(fetchMock, '/api/auth/logout', 'POST')).toHaveLength(1);
    });
  });
});
